"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./SparkboxesPanel.module.css";

type Size = { vcpus: number; ram_gib: number; usd_per_second: string; usd_per_hour: string };
type Runtime = { id: string; pipelines: string[]; guest_implemented: boolean };
type Capabilities = { sizes: Size[]; runtimes: Runtime[]; provisioning_enabled: boolean; management_enabled?: boolean; runtime_enabled?: boolean };
type Box = { id: string; model_id: string; runtime: string; pipeline: string; vcpus: number; ram_gib: number; keep_alive_seconds: number; state: string; desired_state?: string };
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
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [listError, setListError] = useState("");
  const [acting, setActing] = useState(false);
  const [notice, setNotice] = useState("");
  const [testBox, setTestBox] = useState<Box | null>(null);
  const [testInput, setTestInput] = useState("");
  const [testOutput, setTestOutput] = useState("");
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    if (!caps?.management_enabled || !token) { setBoxes([]); return; }
    const controller = new AbortController();
    const load = async () => {
      try {
        const r = await fetch(apiBase + "/v1/sparkboxes", {signal: controller.signal, headers: {Authorization: "Bearer " + token}});
        if (!r.ok) throw new Error("Could not load deployments (" + r.status + ").");
        const result = await r.json();
        if (!controller.signal.aborted) { setBoxes(Array.isArray(result.data) ? result.data : []); setListError(""); }
      } catch (e) { if (!controller.signal.aborted) setListError(e instanceof Error ? e.message : "Could not load deployments."); }
    };
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [caps?.management_enabled, token, apiBase, refresh]);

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

  async function manage(box?: Box) {
    if (!token || !caps?.management_enabled || acting || (!box && (!selected || !report?.compatible))) return;
    if (box && !window.confirm("Request deletion of this Sparkbox?")) return;
    if (!box && !window.confirm(caps.runtime_enabled ? "Deploy this Sparkbox? Active compute, including initialization and keep-alive, is billed to paid credits." : "Queue a deployment intent for operator review? Active compute will be billed if later provisioned.")) return;
    setActing(true); setNotice(""); setError("");
    try {
      const r = await fetch(apiBase + "/v1/sparkboxes" + (box ? "/" + encodeURIComponent(box.id) : ""), {
        method: box ? "DELETE" : "POST",
        headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
        ...(box ? {} : {body: JSON.stringify({model_id: model.trim(), runtime, vcpus: selected!.vcpus, ram_gib: selected!.ram_gib, keep_alive_seconds: idle})})
      });
      const result = await r.json();
      if (!r.ok) throw new Error(typeof result.detail === "string" ? result.detail : "Request failed.");
      setNotice(box ? "Deletion requested. Provider removal is not yet confirmed." : (caps.runtime_enabled ? "Deployment queued. Initialization and hibernation will run automatically." : "Deployment intent queued for operator review."));
      setRefresh(v => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Request failed."); }
    finally { setActing(false); }
  }

  async function runTest() {
    if (!testBox || !token || !testInput.trim() || testing || !caps?.runtime_enabled) return;
    setTesting(true); setTestOutput("");
    const id = "sparkbox/" + testBox.id;
    const embedding = ["feature-extraction", "sentence-similarity"].includes(testBox.pipeline);
    const chat = testBox.pipeline === "text-generation";
    const path = embedding ? "/v1/embeddings" : chat ? "/v1/chat/completions" : "/v1/sparkboxes/" + encodeURIComponent(testBox.id) + "/predict";
    const body = embedding ? {model:id,input:testInput} : chat ? {model:id,messages:[{role:"user",content:testInput}],max_tokens:64} : {input:testInput};
    try {
      const response = await fetch(apiBase + path, {method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
      const payload = await response.json();
      if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : "Inference failed.");
      setTestOutput(JSON.stringify(payload,null,2));
      setRefresh(v=>v+1);
    } catch(e) {setTestOutput(e instanceof Error ? e.message : "Inference failed.");}
    finally {setTesting(false);}
  }

  return <section className={styles.root}>
    <header className={styles.heading}>
      <div><div className={styles.eyebrow}>Infrastructure / CPU inference</div><h1>Sparkboxes</h1>
      <p>Plan a dedicated lightweight model endpoint that hibernates when idle.</p></div>
      <span className={styles.tag}>{caps?.runtime_enabled ? "Private beta" : "Engineering preview"}</span>
    </header>
    <div className={styles.notice}>{caps?.runtime_enabled ? "Active compute is billed to paid credits. Paused compute is free. Full-memory hibernation may retain request data in memory snapshots." : caps?.management_enabled ? "Staging management: deployment intents require operator review. No public inference is enabled." : "Compatibility and pricing estimates are available. Provisioning is not enabled yet."} No charges are incurred by checking a model.</div>
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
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
          <button type="button" className={styles.primary} disabled={!caps.management_enabled || !report.compatible || acting || busy} onClick={() => void manage()}>{caps.runtime_enabled ? "Deploy Sparkbox" : caps.management_enabled ? "Queue deployment for review" : "Provisioning unavailable"}</button>
        </div>}
      </aside>
    </div>}
    {caps?.management_enabled && <div className={styles.panel}><h2>Your Sparkboxes</h2><button type="button" onClick={() => setRefresh(v => v + 1)}>Refresh</button>
      {listError && <p role="alert">{listError}</p>}
      {!boxes.length && !listError && <p>No deployment intents yet.</p>}
      {boxes.map(box => <div key={box.id} className={styles.report}><strong>{box.model_id}</strong><p>{box.runtime} · {box.vcpus} vCPU · {box.ram_gib} GiB · {box.keep_alive_seconds}s keep-alive</p><small>{box.desired_state === "deleted" ? "Deletion requested" : box.state}</small><code>sparkbox/{box.id}</code>{caps.runtime_enabled && box.desired_state !== "deleted" && ["hibernated","active"].includes(box.state) && <button type="button" disabled={testing} onClick={() => {setTestBox(box);setTestInput("");setTestOutput("");}}>Test inference</button>}<button type="button" disabled={acting || box.desired_state === "deleted"} onClick={() => void manage(box)}>Request deletion</button></div>)}
    </div>}
    {testBox && caps?.runtime_enabled && <div className={styles.panel}><h2>Test {testBox.model_id}</h2><p>Runs a billable request using your account session.</p><label htmlFor="sparkbox-test-input">Input</label><textarea id="sparkbox-test-input" rows={4} maxLength={8192} value={testInput} disabled={testing} onChange={e=>setTestInput(e.target.value)}/><button type="button" className={styles.primary} disabled={testing || !testInput.trim()} onClick={()=>void runTest()}>{testing ? "Running…" : "Run inference"}</button><button type="button" disabled={testing} onClick={()=>setTestBox(null)}>Close</button>{testOutput && <pre style={{maxHeight:340,overflow:"auto",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{testOutput}</pre>}</div>}
  </section>;
}
