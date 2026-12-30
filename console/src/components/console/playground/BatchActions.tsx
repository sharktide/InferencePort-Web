"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./BatchActions.module.css";
import { useOptionalOrgContext } from "../OrgContext";
import { Button, IconButton } from "./ui";
import {
	batchRows,
	batchRequestInit,
	batchWorkspaceKey,
	canSpendBatchCredits,
} from "../../../lib/batchWorkspace";

type Job = {
	id: string;
	model: string;
	endpoint: string;
	status: string;
	created_at: number;
	expires_at: number;
	input_file_id: string;
	output_file_id: string | null;
	error_file_id: string | null;
	request_counts: { total: number; completed: number; failed: number };
	errors?: { data: { message: string }[] } | null;
};
type Delivery = {
	id: string;
	status: string;
	can_redeliver: boolean;
	attempt_history_truncated: boolean;
	attempt_history: Array<{
		id: number;
		attempt: number;
		redelivery_count: number;
		attempted_at: string;
		status: string;
		status_code: number | null;
		error: string | null;
	}>;
};
type Page = { data: Job[]; last_id: string | null; has_more: boolean };
const active = new Set(["validating", "in_progress", "finalizing", "cancelling"]);
const chat = "/v1/chat/completions";
const embed = "/v1/embeddings";

function message(error: unknown) {
	return error instanceof Error ? error.message : "Request failed";
}

type Draft = {
	endpoint: typeof chat | typeof embed;
	text: string;
	settings: Record<string, unknown>;
	invalid?: string;
};

export default function BatchActions({
	apiBase,
	session,
	...draft
}: Draft & {
	apiBase: string;
	session: { access_token: string; user: { id: string } } | null;
}) {
	const context = useOptionalOrgContext();
	const org = context?.activeOrg;
	const [open, setOpen] = useState<{ owner: string; create: boolean } | null>(null);
	if (
		!session?.access_token ||
		!session.user?.id ||
		(context && !context.workspaceReady) ||
		(context?.activeSlug && context.activeSlug !== org?.slug)
	)
		return null;
	const owner = batchWorkspaceKey(apiBase, session.user.id, org?.id);
	const canSpend = canSpendBatchCredits(org?.role);
	return (
		<div className={styles.actions}>
			{canSpend && (
				<Button
					variant="ghost"
					icon="plus"
					aria-haspopup="dialog"
					onClick={() => setOpen({ owner, create: true })}
				>
					Run batch
				</Button>
			)}
			<Button
				variant="ghost"
				icon="clock-countdown"
				aria-haspopup="dialog"
				onClick={() => setOpen({ owner, create: false })}
			>
				Batch history
			</Button>
			{open?.owner === owner && (
				<Workspace
					key={owner}
					apiBase={apiBase}
					token={session.access_token}
					orgSlug={org?.slug}
					name={org?.name ?? "Personal account"}
					canSpend={canSpend}
					draft={draft}
					create={open.create}
					close={() => setOpen(null)}
				/>
			)}
		</div>
	);
}

function Workspace({
	apiBase,
	token,
	orgSlug,
	canSpend,
	draft,
	name,
	create,
	close,
}: {
	apiBase: string;
	token: string;
	orgSlug?: string;
	canSpend: boolean;
	draft: Draft;
	name: string;
	create: boolean;
	close: () => void;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const el = dialog.current!;
		el.showModal();
		return () => el.close();
	}, []);
	const [creating, setCreating] = useState(create);
	const [text, setText] = useState(draft.text);
	const lines = text
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
	const [page, setPage] = useState<Page | null>(null);
	const [history, setHistory] = useState<string[]>([]);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [busy, setBusy] = useState("");
	const hookUrl = useRef<HTMLInputElement>(null);
	const hookSecret = useRef<HTMLInputElement>(null);
	const [events, setEvents] = useState<Record<string, Delivery | null>>({});
	const [deleted, setDeleted] = useState<string[]>([]);
	const [endpoint, setEndpoint] = useState<string>(draft.endpoint);
	const [file, setFile] = useState<File | null>(null);
	const [uploaded, setUploaded] = useState("");
	const [uncertain, setUncertain] = useState(false);
	const [version, setVersion] = useState(0);
	const picker = useRef<HTMLInputElement>(null);
	const action = useRef<AbortController | null>(null);
	useEffect(() => () => action.current?.abort(), []);
	const request = useCallback(
		async (path: string, signal: AbortSignal, init: RequestInit = {}) => {
			const response = await fetch(
				apiBase.replace(/\/$/, "") + "/v1/" + path,
				batchRequestInit(apiBase, token, orgSlug, init, signal),
			);
			if (!response.ok) {
				const payload = await response.json().catch(() => null);
				throw new Error(
					payload?.error?.message ||
						(response.status === 503
							? "Batch processing is unavailable."
							: "Request failed (" + response.status + ")"),
				);
			}
			return response;
		},
		[apiBase, token, orgSlug],
	);
	const cursor = history.at(-1);
	const [loadError, setLoadError] = useState("");
	useEffect(() => {
		const controller = new AbortController();
		let timer: ReturnType<typeof setTimeout>;
		async function refresh() {
			try {
				const result: Page = await (
					await request(
						"batches?limit=10" + (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
						controller.signal,
					)
				).json();
				if (controller.signal.aborted) return;
				setPage(result);
				setLoadError("");
				if (result.data.some((j) => active.has(j.status))) timer = setTimeout(refresh, 10000);
			} catch (e) {
				if (!controller.signal.aborted) setLoadError(message(e));
			}
		}
		void refresh();
		return () => {
			controller.abort();
			clearTimeout(timer);
		};
	}, [request, cursor, version]);
	function reload() {
		setVersion((v) => v + 1);
	}
	function move(cursors: string[]) {
		setHistory(cursors);
		setPage(null);
		reload();
	}
	async function run(label: string, fn: (signal: AbortSignal) => Promise<void>) {
		if (action.current) return;
		action.current = new AbortController();
		setBusy(label);
		setError("");
		setNotice("");
		try {
			await fn(action.current.signal);
		} catch (e) {
			setError(message(e));
		} finally {
			action.current = null;
			setBusy("");
		}
	}
	function reset() {
		if (hookUrl.current) hookUrl.current.value = "";
		if (hookSecret.current) hookSecret.current.value = "";
		setFile(null);
		setUploaded("");
		setUncertain(false);
		if (picker.current) picker.current.value = "";
	}
	function submit() {
		if (!canSpend || uncertain) return;
		void run("Submitting", async (signal) => {
			const url = hookUrl.current?.value.trim() || "";
			const signingKey = hookSecret.current?.value || "";
			if (url || signingKey) {
				if (
					!url.startsWith("https://") ||
					!hookUrl.current?.checkValidity() ||
					signingKey.length < 16 ||
					signingKey.length > 256
				)
					throw new Error(
						"Enter an HTTPS webhook URL and a 16–256 character signing secret, or clear both fields.",
					);
			}
			let id = uploaded;
			if (!id) {
				const form = new FormData();
				form.append("purpose", "batch");
				const input =
					file ??
					new File(batchRows(lines, draft.endpoint, draft.settings), "playground.jsonl", {
						type: "application/jsonl",
					});
				if (!input.size || input.size > 200000000)
					throw new Error("Choose a nonempty file up to 200 MB.");
				form.append("file", input);
				id = (await (await request("files", signal, { method: "POST", body: form })).json()).id;
				setUploaded(id);
			}
			try {
				const job: Job = await (
					await request("batches", signal, {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({
							input_file_id: id,
							endpoint: file ? endpoint : draft.endpoint,
							completion_window: "24h",
							...(url ? { webhook: { url, secret: signingKey } } : {}),
						}),
					})
				).json();
				reset();
				setCreating(false);
				setNotice("Queued " + job.id);
				move([]);
			} catch (e) {
				setUncertain(true);
				move([]);
				throw e;
			}
		});
	}
	function remove(id: string) {
		if (!window.confirm("Delete this file permanently? Other jobs using it may lose access.")) return;
		void run("Deleting", async (signal) => {
			await request("files/" + encodeURIComponent(id), signal, {
				method: "DELETE",
			});
			if (uploaded === id) reset();
			setDeleted((ids) => [...ids, id]);
			setNotice("Deleted " + id);
		});
	}
	function download(id: string) {
		void run("Downloading", async (signal) => {
			const blob = await (await request("files/" + encodeURIComponent(id) + "/content", signal)).blob();
			const link = document.createElement("a");
			link.href = URL.createObjectURL(blob);
			link.download = id + ".jsonl";
			link.click();
			setTimeout(() => URL.revokeObjectURL(link.href), 30000);
		});
	}
	function cancel(id: string) {
		if (
			!window.confirm(
				"Cancel this batch? Requests already processed by the provider may still incur charges.",
			)
		)
			return;
		void run("Cancelling", async (signal) => {
			await request("batches/" + encodeURIComponent(id) + "/cancel", signal, {
				method: "POST",
			});
			setNotice("Cancellation requested");
			reload();
		});
	}
	function deliveries(jobId: string, eventId?: string) {
		if (
			eventId &&
			!window.confirm(
				"Start another delivery cycle for this event? Your receiver may have already processed it.",
			)
		)
			return;
		void run(eventId ? "Requeuing webhook" : "Checking delivery", async (signal) => {
			const path = "batches/" + encodeURIComponent(jobId) + "/webhook/deliveries";
			const event: Delivery | null = eventId
				? await (
						await request(path + "/" + encodeURIComponent(eventId) + "/redeliver", signal, {
							method: "POST",
						})
					).json()
				: ((await (await request(path, signal)).json()).data[0] ?? null);
			setEvents((previous) => ({ ...previous, [jobId]: event }));
		});
	}
	const example = {
		custom_id: "row-1",
		method: "POST",
		url: endpoint,
		body: {
			model: draft.settings.model || "YOUR_MODEL_ID",
			...(endpoint === chat
				? { messages: [{ role: "user", content: "Name a planet." }] }
				: { input: "A short paragraph." }),
		},
	};
	return (
		<dialog
			ref={dialog}
			className={styles.dialog}
			aria-label="Batches"
			onCancel={(e) => {
				e.preventDefault();
				if (!busy) close();
			}}
		>
			<header className={styles.row}>
				<div>
					<h2>Batches</h2>
					<small>{name}</small>
				</div>
				<IconButton icon="x" label="Close batches" onClick={close} disabled={!!busy} />
			</header>
			<div className={styles.root}>
				{canSpend && creating && (
					<section className={styles.box}>
						<div className={styles.row}>
							<h3>New batch</h3>
							<small>24-hour target · Up to 50,000 inputs</small>
						</div>
						{!file && (
							<>
								<label>
									{draft.endpoint === chat ? "Prompts" : "Texts"} ·{" "}
									{String(draft.settings.model || "Select a model")}
									<textarea
										rows={4}
										value={text}
										disabled={!!busy || !!uploaded}
										placeholder="One independent request per line"
										onChange={(e) => setText(e.target.value)}
									/>
								</label>
								<small>
									One request per nonempty line. Uses your playground settings.
									{draft.endpoint === chat &&
										" Includes the system prompt. Excludes chat history and attachments."}
								</small>
								{draft.invalid && <p role="alert">{draft.invalid}</p>}
								{lines.length > 50000 && <p role="alert">Use at most 50,000 lines.</p>}
							</>
						)}
						<details>
							<summary>{file ? file.name : "Use a JSONL file instead"}</summary>
							<div className={styles.fields}>
								<label>
									Endpoint
									<select
										disabled={!!busy}
										value={endpoint}
										onChange={(e) => setEndpoint(e.target.value)}
									>
										<option value={chat}>Chat completions</option>
										<option value={embed}>Embeddings</option>
										<option value="/v1/responses">Responses</option>
									</select>
								</label>
								<label>
									Input file
									<input
										ref={picker}
										disabled={!!busy || !!uploaded}
										type="file"
										accept=".jsonl"
										onChange={(e) => {
											setFile(e.target.files?.[0] || null);
											setError("");
										}}
									/>
								</label>
							</div>
							{file && (
								<button
									disabled={!!busy || !!uploaded}
									onClick={() => {
										reset();
										setEndpoint(draft.endpoint);
									}}
								>
									Remove file
								</button>
							)}
							<small>Up to 200 MB. The file replaces playground inputs and settings.</small>
							{file && (!file.size || file.size > 200000000) && (
								<p role="alert">Choose a nonempty file up to 200 MB.</p>
							)}
							<details>
								<summary>JSONL format</summary>
								<p>
									Use one model and endpoint per file, a unique custom_id per line and no
									streaming. The file supplies its own model and settings. Provider-native
									batch routing is used when the model supports it; some providers support
									chat completions only.
								</p>
								<pre>{JSON.stringify(example)}</pre>
							</details>
						</details>
						<details>
							<summary>Completion webhook (optional)</summary>
							<p>
								Receive a signed event when the batch finishes. Save a separate signing secret
								on your receiver before queuing.
							</p>
							<label>
								HTTPS URL
								<input
									autoComplete="off"
									ref={hookUrl}
									type="url"
									placeholder="https://example.com/events"
									disabled={!!busy}
								/>
							</label>
							<label>
								Signing secret
								<input
									autoComplete="new-password"
									ref={hookSecret}
									type="password"
									placeholder="16–256 characters"
									disabled={!!busy}
								/>
							</label>
						</details>
						<details>
							<summary>Pricing and credit holds</summary>
							<p>
								Lightning reserves credits for estimated input and output before sending a
								native batch. Actual usage can exceed the estimate. The minimum positive
								charge is 0.0001 credits per batch. If a charge fails, the error file lists
								that request as billing_failed.
							</p>
							<p>
								Unused credits are released when the batch ends. If the provider may have
								accepted a submission but did not confirm it, the hold remains until
								reconciliation. Synchronous replay, when enabled, uses standard per-request
								prices.
							</p>
						</details>
						<small>
							Batch files are stored for 30 days by default. Zero data retention does not apply.
						</small>
						<button
							className={styles.primary}
							disabled={
								!!busy ||
								!page ||
								!!loadError ||
								uncertain ||
								(file
									? !file.size || file.size > 200000000
									: !draft.settings.model ||
										!!draft.invalid ||
										!lines.length ||
										lines.length > 50000)
							}
							onClick={submit}
						>
							{file
								? "Queue file · " + file.name
								: "Queue batch · " +
									lines.length +
									(lines.length === 1 ? " request" : " requests")}
						</button>
						{uploaded && uncertain && (
							<div className={styles.box}>
								<p>
									Lightning does not resubmit automatically. Check recent jobs for input{" "}
									{uploaded} before retrying: a second submission can create another
									provider batch and incur additional charges.
								</p>
								<div className={styles.row}>
									<button onClick={() => setUncertain(false)}>Allow retry</button>
									<button onClick={reset}>Clear selection</button>
									<button disabled={!!busy} onClick={() => remove(uploaded)}>
										Delete upload
									</button>
								</div>
							</div>
						)}
					</section>
				)}
				<div role="status">{busy ? busy + "…" : notice}</div>
				{error && <p role="alert">{error}</p>}
				<div className={styles.row}>
					<h3>Batch history</h3>
					<button onClick={reload}>Refresh</button>
				</div>
				{loadError && <p role="alert">{loadError}</p>}
				{!page && !loadError && <p>Loading batches…</p>}
				{page && !page.data.length && <p className={styles.box}>No batches yet.</p>}
				{page?.data.map((job) => {
					const { total, completed, failed } = job.request_counts;
					const delivery = events[job.id];
					return (
						<article className={styles.box} key={job.id}>
							<div className={styles.row}>
								<div>
									<h3>{job.model}</h3>
									<small>
										{job.endpoint} · {new Date(job.created_at * 1000).toLocaleString()}
										{active.has(job.status) && job.expires_at
											? " · Expires " + new Date(job.expires_at * 1000).toLocaleString()
											: ""}
									</small>
								</div>
								<span className={styles.state} data-status={job.status}>
									{job.status.replaceAll("_", " ")}
								</span>
							</div>
							<progress
								max={total || 1}
								value={completed + failed}
								aria-label="Processed requests"
							/>
							<div className={styles.row}>
								<span>
									{completed} completed · {failed} failed · {total} total
								</span>
								{canSpend && active.has(job.status) && (
									<button
										disabled={!!busy || job.status === "cancelling"}
										onClick={() => cancel(job.id)}
									>
										Cancel batch
									</button>
								)}
							</div>
							{job.errors?.data.map((e) => (
								<p key={e.message} role="alert">
									{e.message}
								</p>
							))}
							{job.output_file_id && !deleted.includes(job.output_file_id) && (
								<button disabled={!!busy} onClick={() => download(job.output_file_id!)}>
									Download results
								</button>
							)}
							<details>
								<summary>Files and identifiers</summary>
								<code>{job.id}</code>
								{(
									[
										["Input", job.input_file_id],
										["Results", job.output_file_id],
										["Errors", job.error_file_id],
									] as const
								).map(
									([label, id]) =>
										id &&
										!deleted.includes(id) && (
											<div className={styles.row} key={id}>
												<code>{id}</code>
												<div className={styles.row}>
													<button disabled={!!busy} onClick={() => download(id)}>
														Download {label.toLowerCase()}
													</button>
													{canSpend && !active.has(job.status) && (
														<button
															aria-label={"Delete " + label}
															disabled={!!busy}
															onClick={() => remove(id)}
														>
															Delete
														</button>
													)}
												</div>
											</div>
										),
								)}
							</details>
							{!active.has(job.status) && (
								<details>
									<summary>Webhook delivery</summary>
									<div className={styles.row}>
										<button disabled={!!busy} onClick={() => deliveries(job.id)}>
											Check delivery
										</button>
										{canSpend && delivery?.can_redeliver && (
											<button
												disabled={!!busy}
												onClick={() => deliveries(job.id, delivery.id)}
											>
												Redeliver
											</button>
										)}
									</div>
									{delivery === null && <p>No webhook event for this batch.</p>}
									{delivery && (
										<>
											<p>
												{delivery.status} · {delivery.id}
											</p>
											{delivery.attempt_history_truncated && (
												<small>
													Showing the latest {delivery.attempt_history.length}{" "}
													attempts
												</small>
											)}
											{delivery.attempt_history.map((a) => (
												<p key={a.id}>
													{new Date(a.attempted_at).toLocaleString()} · Cycle{" "}
													{a.redelivery_count + 1}, attempt {a.attempt} · {a.status}
													{a.status_code
														? " · HTTP " + a.status_code
														: a.error
															? " · " + a.error
															: ""}
												</p>
											))}
										</>
									)}
								</details>
							)}
						</article>
					);
				})}
				<div className={styles.row}>
					{history.length > 0 && <button onClick={() => move(history.slice(0, -1))}>Newer</button>}
					{page?.has_more && page.last_id && (
						<button onClick={() => move([...history, page.last_id!])}>Older</button>
					)}
				</div>
			</div>
		</dialog>
	);
}
