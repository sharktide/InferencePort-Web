"use client";
import { useEffect, useRef, useState } from "react";
import BucketDialog from "./BucketDialog";
import LoadingState from "../LoadingState";
import type { AssetCall } from "./AssetStorageSettings";
import ui from "./AssetStorage.module.css";

type Alias = { name: string; model: string; target_model: string };
type Target = { id: string; name: string; modality: string };
type Data = { aliases: Alias[]; targets: Target[] };
const PATH = "/v1/model-aliases";
function nameError(name: string): string {
  if (/^(agent\/|hf\/)/i.test(name)) return "Model IDs starting with agent/ or hf/ are reserved.";
  if (!name || name.length > 200 || name !== name.trim() || /[\x00-\x1f\x7f]/.test(name)) return "Enter a nonempty model ID without surrounding whitespace or control characters.";
  return "";
}

export default function ModelAliasSettings({ call, onClose }: { call: AssetCall; onClose: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"list" | "create" | "edit" | "delete">("list");
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [filter, setFilter] = useState("");
  const epoch = useRef(0);
  const pending = useRef(false);
  useEffect(() => {
    const seq = ++epoch.current;
    setData(null); setError(""); setMode("list");
    call(PATH).then((value: Data) => {
      if (!Array.isArray(value?.aliases) || !Array.isArray(value?.targets)) throw new Error("Invalid alias settings response.");
      if (seq === epoch.current) setData(value);
    }).catch(e => { if (seq === epoch.current) setError(e instanceof Error ? e.message : "Unable to load model aliases."); });
    return () => { ++epoch.current; };
  }, [call, retry]);
  function edit(next: "create" | "edit" | "delete", alias?: Alias) {
    if (pending.current) return;
    setError(""); setName(alias?.name || ""); setTarget(alias?.target_model || ""); setFilter(""); setMode(next);
  }
  async function save() {
    if (pending.current || !data || mode === "list") return;
    if (mode !== "delete" && nameError(name)) { setError(nameError(name)); return; }
    if (mode !== "delete" && !data.targets.some(t => t.id === target)) { setError("Select an eligible target model."); return; }
    const seq = epoch.current;
    pending.current = true; setBusy(true); setError("");
    try {
      const method = mode === "create" ? "POST" : mode === "edit" ? "PUT" : "DELETE";
      await call(PATH + "/item?" + new URLSearchParams({ name }).toString(), { method, ...(mode === "delete" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target_model: target }) }) });
      // Refresh even if the session changed while the write was in flight.
      setRetry(n => n + 1);
    } catch (e) {
      if (seq === epoch.current) setError(e instanceof Error ? e.message : "Unable to save model alias.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const footer = <div className={ui.footer}>
    <button type="button" className="ghost" disabled={busy} onClick={mode === "list" ? onClose : () => { setMode("list"); setError(""); }}>{mode === "list" ? "Done" : "Cancel"}</button>
    {mode === "list" && data && <button type="button" className={ui.save} disabled={busy} onClick={() => edit("create")}>Create alias</button>}
    {mode !== "list" && <button type="button" className={ui.save} disabled={busy || (mode !== "delete" && (!!nameError(name) || !data?.targets.some(t => t.id === target)))} onClick={() => void save()}>{busy ? "Saving…" : mode === "delete" ? "Delete alias" : "Save alias"}</button>}
  </div>;
  const matches = data?.targets.filter(t => t.id === target || (t.name + " " + t.id + " " + t.modality).toLowerCase().includes(filter.toLowerCase())) || [];
  return <BucketDialog title="Model aliases" description="Stable model IDs for every API key in this workspace." compact busy={busy} onClose={onClose} footer={footer}>
    <div className={ui.form}>
      {!data ? error ? <div className={ui.loadError}><p role="alert" className={ui.error}>{error}</p><button type="button" className="ghost" onClick={() => setRetry(n => n + 1)}>Retry</button></div> : <LoadingState label="Loading aliases" compact/> : <>
        {mode === "list" && <>
          {data.aliases.length === 0 && <p className={ui.hint}>No aliases yet. Create a stable model ID to change its target without updating your application.</p>}
          {data.aliases.map(alias => <div className={ui.aliasRow} key={alias.name}>
            <div className={ui.settingCopy}><strong>{alias.model}</strong><p>{alias.target_model}{!data.targets.some(t => t.id === alias.target_model) ? " · Unavailable" : ""}</p></div>
            <div className={ui.aliasActions}><button type="button" className="ghost" disabled={busy} onClick={() => edit("edit", alias)}>Edit</button><button type="button" className="ghost" disabled={busy} onClick={() => edit("delete", alias)}>Delete</button></div>
          </div>)}
        </>}
        {(mode === "create" || mode === "edit") && <>
          <label className={ui.field}>Alias name<input disabled={busy || mode === "edit"} placeholder="production" maxLength={200} value={name} onChange={e => setName(e.target.value)}/></label>
          <p className={ui.hint}>Use this exact model ID in your application. Existing model IDs, public aliases, and the agent/ and hf/ namespaces are reserved.</p>
          {name && nameError(name) && <p className={ui.error} role="alert">{nameError(name)}</p>}
          <label className={ui.field}>Search target models<input disabled={busy} value={filter} onChange={e => setFilter(e.target.value)} placeholder="Search model name or ID"/></label>
          <label className={ui.field}>Target model<select disabled={busy} value={target} onChange={e => setTarget(e.target.value)}>
            <option value="">Select a model</option>
            {target && !data.targets.some(t => t.id === target) && <option value={target} disabled>{target} (unavailable)</option>}
            {matches.map(t => <option key={t.id} value={t.id}>{t.name} · {t.modality} · {t.id}</option>)}
          </select></label>
          <p className={ui.hint}>Requests are billed and checked against the resolved model. Changing the target affects new requests only.</p>
        </>}
        {mode === "delete" && <p>Delete <strong>{name}</strong>? New requests using this ID will fail until it is recreated.</p>}
        {error && <p className={ui.error} role="alert">{error}</p>}
      </>}
    </div>
  </BucketDialog>;
}
