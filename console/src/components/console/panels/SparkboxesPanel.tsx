"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./SparkboxesPanel.module.css";

type Size = { vcpus: number; ram_gib: number; usd_per_second: string; usd_per_hour: string };
type Runtime = { id: string; pipelines: string[]; guest_implemented: boolean };
type Capabilities = { sizes: Size[]; runtimes: Runtime[]; provisioning_enabled: boolean };
type Report = {
  compatible: boolean; provisionable: boolean; issues: string[]; warnings: string[];
  manifest: { model_id: string; revision: string | null; runtime: string | null; pipeline: string | null };
  license: string | null; estimated_weight_bytes: number | null;
  usd_per_active_hour: string; usd_per_active_second: string;
};

export default function SparkboxesPanel({session, apiBase}: { session: any; apiBase: string }) {
  const token = session?.access_token;
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [model, setModel] = useState("BAAI/bge-small-en-v1.5");
  const [size, setSize] = useState("2:4");
  const [runtime, setRuntime] = useState("auto");
  const [idle, setIdle] = useState(15);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!token) return;
    const abort = new AbortController();
    setCaps(null); setReport(null); setError("");
    fetch(apiBase + "/v1/sparkboxes/capabilities", {
      signal: abort.signal, headers: { Authorization: "Bearer " + token }
    }).then(async r => {
      if (!r.ok) throw new Error("Sparkboxes preview is unavailable (" + r.status + ").");
      const data: Capabilities = await r.json();
      if (!Array.isArray(data.sizes) || !Array.isArray(data.runtimes)) throw new Error("Invalid capabilities response.");
      if (!abort.signal.aborted) setCaps(data);
    }).catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [token, apiBase, retry]);

  const selected = caps?.sizes.find(s => size === s.vcpus + ":" + s.ram_gib);
  const runtimeInfo = caps?.runtimes.find(r => r.id === runtime);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), [token, apiBase]);
  useEffect(() => { setReport(null); }, [model, size, runtime, idle]);

  async function inspect(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || busy || !token) return;
    const controller = new AbortController();
    request.current = controller; setBusy(true); setError(""); setReport(null);
    try {
      const r = await fetch(apiBase + "/v1/sparkboxes/compatibility", {
        method: "POST", signal: controller.signal,
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ model_id: model.trim(), runtime, vcpus: selected.vcpus,
          ram_gib: selected.ram_gib, keep_alive_seconds: idle })
      });
      const data = await r.json();
      if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Compatibility check failed.");
      if (!controller.signal.aborted) setReport(data);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Compatibility check failed.");
    } finally { setBusy(false); }
  }

  return <section className={styles.root}>
    <header className={styles.heading}>
      <div><div className={styles.eyebrow}>Infrastructure / CPU inference</div><h1>Sparkboxes</h1>
      <p>Plan a dedicated lightweight model endpoint that hibernates when idle.</p></div>
      <span className={styles.tag}>Engineering preview</span>
    </header>
    <div className={styles.notice}>Compatibility and pricing estimates are available. Provisioning is not enabled yet. No charges are incurred by checking a model.</div>
    {error && <div role="alert" className={styles.error}>{error}{!caps && <button onClick={() => setRetry(n => n + 1)}>Retry</button>}</div>}
    {!caps && !error && <p role="status">Loading configurations…</p>}
    {caps && <div className={styles.columns}>
      <form className={styles.panel} onSubmit={inspect}>
        <h2>Configure a Sparkbox</h2>
        <label htmlFor="sb-model">Hugging Face model ID</label>
        <input id="sb-model" value={model} disabled={busy} maxLength={193} required onChange={e => setModel(e.target.value)} placeholder="organization/model" />
        <fieldset disabled={busy}><legend>Compute</legend><div className={styles.sizes}>
          {caps.sizes.map(s => { const id = s.vcpus + ":" + s.ram_gib; return <label key={id} className={styles.size} data-selected={size === id}>
            <input type="radio" name="sb-size" value={id} checked={size === id} onChange={() => setSize(id)} />
            <span><strong>{s.vcpus} vCPU · {s.ram_gib} GiB</strong><small>${Number(s.usd_per_hour).toFixed(4)}/hour active</small></span>
          </label>; })}
        </div></fieldset>
        <label htmlFor="sb-runtime">Runtime</label>
        <select id="sb-runtime" disabled={busy} value={runtime} onChange={e => setRuntime(e.target.value)}>
          <option value="auto">Automatic recommendation</option>
          {caps.runtimes.map(r => <option key={r.id} value={r.id}>{r.id}{r.guest_implemented ? "" : " (planned)"}</option>)}
        </select>
        {runtimeInfo && <small>{runtimeInfo.pipelines.join(", ")}</small>}
        <label htmlFor="sb-idle">Post-request keep-alive</label>
        <select id="sb-idle" disabled={busy} value={idle} onChange={e => setIdle(Number(e.target.value))}>
          {[0, 5, 15, 30, 60, 120, 300].map(n => <option key={n} value={n}>{n === 0 ? "Suspend immediately" : n + " seconds"}</option>)}
        </select>
        <button className={styles.primary} disabled={busy || !selected || !model.trim()}>{busy ? "Inspecting model…" : "Check compatibility"}</button>
      </form>
      <aside className={styles.panel}>
        <h2>Estimated compute</h2>
        <div className={styles.price}>${Number(selected?.usd_per_hour ?? 0).toFixed(4)}<small> / active hour</small></div>
        <dl><dt>Paused compute</dt><dd>$0 / hour</dd><dt>Keep-alive per isolated request</dt><dd>${(Number(selected?.usd_per_second ?? 0) * idle).toFixed(6)}</dd></dl>
        <p>Indicative rates; build costs, provider constraints and actual memory usage are not yet verified.</p>
        {report && <div className={styles.report} role="status">
          <h3>{report.compatible ? "Metadata checks passed" : "Configuration needs changes"}</h3>
          <dl><dt>Pipeline</dt><dd>{report.manifest.pipeline ?? "Unknown"}</dd><dt>Runtime</dt><dd>{report.manifest.runtime ?? "Unknown"}</dd><dt>License</dt><dd>{report.license ?? "Unknown"}</dd><dt>Weight estimate</dt><dd>{report.estimated_weight_bytes == null ? "Unknown" : (report.estimated_weight_bytes / 1048576).toFixed(1) + " MiB"}</dd><dt>Revision</dt><dd className={styles.revision}>{report.manifest.revision ?? "Unknown"}</dd></dl>
          {report.issues.length > 0 && <ul>{report.issues.map((x,i) => <li key={i}>{x}</li>)}</ul>}
          {report.warnings.map((x,i) => <p key={i}>{x}</p>)}
          <button disabled>Provisioning unavailable</button>
        </div>}
      </aside>
    </div>}
  </section>;
}
