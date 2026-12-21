"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./BatchesPanel.module.css";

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
const active = new Set([
  "validating",
  "in_progress",
  "finalizing",
  "cancelling",
]);
const chat = "/v1/chat/completions";
const embed = "/v1/embeddings";

function message(error: unknown) {
  return error instanceof Error ? error.message : "Request failed";
}

export default function BatchesPanel({ apiBase }: { apiBase: string }) {
  const [secret, setSecret] = useState("");
  return (
    <section className={styles.root}>
      <header className={styles.row}>
        <div>
          <h1>Batches</h1>
          <p>Run chat or embedding requests from a JSONL file.</p>
        </div>
        {secret && (
          <button onClick={() => setSecret("")}>Disconnect key</button>
        )}
      </header>
      {!secret ? (
        <form
          method="post"
          className={styles.box}
          onSubmit={(e) => {
            e.preventDefault();
            const key = String(
              new FormData(e.currentTarget).get("token") || "",
            ).trim();
            if (key) setSecret(key);
          }}
        >
          <h2>Connect a Lightning API key</h2>
          <p>
            Each key has its own jobs and files. Use the same key to retrieve
            results. The key determines which account or organization pays.
            Native batches reserve credits before submission. Your batch rate or
            contract applies to successful requests.
          </p>
          <div className={styles.row}>
            <input
              type="password"
              autoComplete="off"
              name="token"
              aria-label="Lightning API key"
              placeholder="Lightning API key"
              required
            />
            <button className={styles.primary}>Connect</button>
          </div>
          <small>
            The console keeps this key in memory until you disconnect or leave
            the page. Lightning encrypts it while jobs are active.
          </small>
        </form>
      ) : (
        <Workspace apiBase={apiBase} secret={secret} />
      )}
    </section>
  );
}

function Workspace({ apiBase, secret }: { apiBase: string; secret: string }) {
  const [page, setPage] = useState<Page | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const hookUrl = useRef<HTMLInputElement>(null);
  const hookSecret = useRef<HTMLInputElement>(null);
  const [events, setEvents] = useState<Record<string, Delivery | null>>({});
  const [deleted, setDeleted] = useState<string[]>([]);
  const [endpoint, setEndpoint] = useState(chat);
  const [file, setFile] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [version, setVersion] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const action = useRef<AbortController | null>(null);
  useEffect(() => () => action.current?.abort(), []);
  const request = useCallback(
    async (path: string, signal: AbortSignal, init: RequestInit = {}) => {
      const base = new URL(apiBase);
      if (
        base.protocol !== "https:" ||
        !(
          base.hostname === "api.inferenceport.ai" ||
          base.hostname === "staging-api.inferenceport.ai" ||
          base.hostname.endsWith(".api.inferenceport.ai")
        )
      ) {
        throw new Error(
          "Connect to a trusted Lightning API endpoint to use batches.",
        );
      }
      const response = await fetch(apiBase + "/v1/" + path, {
        ...init,
        signal,
        cache: "no-store",
        redirect: "error",
        headers: { ...init.headers, Authorization: "Bearer " + secret },
      });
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
    [apiBase, secret],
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
            "batches?limit=10" +
              (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
            controller.signal,
          )
        ).json();
        if (controller.signal.aborted) return;
        setPage(result);
        setLoadError("");
        if (result.data.some((j) => active.has(j.status)))
          timer = setTimeout(refresh, 10000);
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
  async function run(
    label: string,
    fn: (signal: AbortSignal) => Promise<void>,
  ) {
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
    if (!file || uncertain) return;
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
        if (signingKey === secret)
          throw new Error(
            "Use a dedicated signing secret distinct from your API key.",
          );
      }
      let id = uploaded;
      if (!id) {
        const form = new FormData();
        form.append("purpose", "batch");
        form.append("file", file);
        id = (
          await (
            await request("files", signal, { method: "POST", body: form })
          ).json()
        ).id;
        setUploaded(id);
      }
      try {
        const job: Job = await (
          await request("batches", signal, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              input_file_id: id,
              endpoint,
              completion_window: "24h",
              ...(url ? { webhook: { url, secret: signingKey } } : {}),
            }),
          })
        ).json();
        reset();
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
    if (
      !window.confirm(
        "Delete this file permanently? Other jobs using it may lose access.",
      )
    )
      return;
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
      const blob = await (
        await request("files/" + encodeURIComponent(id) + "/content", signal)
      ).blob();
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
    void run(
      eventId ? "Requeuing webhook" : "Checking delivery",
      async (signal) => {
        const path =
          "batches/" + encodeURIComponent(jobId) + "/webhook/deliveries";
        const event: Delivery | null = eventId
          ? await (
              await request(
                path + "/" + encodeURIComponent(eventId) + "/redeliver",
                signal,
                { method: "POST" },
              )
            ).json()
          : ((await (await request(path, signal)).json()).data[0] ?? null);
        setEvents((previous) => ({ ...previous, [jobId]: event }));
      },
    );
  }
  const example = {
    custom_id: "row-1",
    method: "POST",
    url: endpoint,
    body: {
      model: "YOUR_MODEL_ID",
      ...(endpoint === chat
        ? { messages: [{ role: "user", content: "Name a planet." }] }
        : { input: "A short paragraph." }),
    },
  };
  return (
    <>
      <section className={styles.box}>
        <h2>New batch</h2>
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
          <button
            className={styles.primary}
            disabled={
              !!busy ||
              !page ||
              !!loadError ||
              !file ||
              uncertain ||
              !file.size ||
              file.size > 200000000
            }
            onClick={submit}
          >
            Queue batch
          </button>
        </div>
        <details>
          <summary>Completion webhook (optional)</summary>
          <p>
            Receive a signed event when the batch finishes. Save a separate
            signing secret on your receiver before queuing.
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
        <small>
          24-hour target · 200 MB maximum · 50,000 requests or embedding inputs
        </small>
        {file && (!file.size || file.size > 200000000) && (
          <p role="alert">Choose a nonempty file up to 200 MB.</p>
        )}
        <details>
          <summary>JSONL format</summary>
          <p>
            Use one model and endpoint per file, a unique custom_id per line and
            no streaming. Replace YOUR_MODEL_ID with a Lightning model ID.
            Provider-native batch routing is used when the model supports it;
            some providers support chat completions only.
          </p>
          <pre>{JSON.stringify(example)}</pre>
        </details>
        <p>
          Lightning reserves credits for estimated input and output before
          sending a native batch. Actual usage can exceed the estimate. The
          minimum positive charge is 0.0001 credits per batch. If a charge
          fails, the error file lists that request as billing_failed.
        </p>
        <p>
          Unused credits are released when the batch ends. If the provider may
          have accepted a submission but did not confirm it, the hold remains
          until reconciliation. Synchronous replay, when enabled, uses standard
          per-request prices.
        </p>
        <p>
          Batch files are stored for 30 days by default. Zero data retention
          does not apply.
        </p>
        {uploaded && uncertain && (
          <div className={styles.box}>
            <p>
              Lightning does not resubmit automatically. Check recent jobs for
              input {uploaded} before retrying: a second submission can create
              another provider batch and incur additional charges.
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
      <div role="status">{busy ? busy + "…" : notice}</div>
      {error && <p role="alert">{error}</p>}
      <div className={styles.row}>
        <h2>Batch history</h2>
        <button onClick={reload}>Refresh</button>
      </div>
      {loadError && <p role="alert">{loadError}</p>}
      {!page && !loadError && <p>Loading batches…</p>}
      {page && !page.data.length && (
        <p className={styles.box}>No batches for this key yet.</p>
      )}
      {page?.data.map((job) => {
        const { total, completed, failed } = job.request_counts;
        const delivery = events[job.id];
        return (
          <article className={styles.box} key={job.id}>
            <div className={styles.row}>
              <div>
                <h3>{job.model}</h3>
                <small>
                  {job.endpoint} ·{" "}
                  {new Date(job.created_at * 1000).toLocaleString()}
                  {active.has(job.status) && job.expires_at
                    ? " · Expires " +
                      new Date(job.expires_at * 1000).toLocaleString()
                    : ""}
                </small>
              </div>
              <span className={styles.state}>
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
              {active.has(job.status) && (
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
            <details open={!!job.output_file_id || !!job.error_file_id}>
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
                        {!active.has(job.status) && (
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
                  {delivery?.can_redeliver && (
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
                        {a.redelivery_count + 1}, attempt {a.attempt} ·{" "}
                        {a.status}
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
        {history.length > 0 && (
          <button onClick={() => move(history.slice(0, -1))}>Newer</button>
        )}
        {page?.has_more && page.last_id && (
          <button onClick={() => move([...history, page.last_id!])}>
            Older
          </button>
        )}
      </div>
    </>
  );
}
