"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { errorMessage } from "../playground/api";
import AssetStorageEditor, { defaultAssetPolicy, type AssetPolicy } from "./AssetStorageEditor";
import ui from "./AssetStorage.module.css";
import BucketDialog from "./BucketDialog";
import LoadingState from "../LoadingState";
import { loadAssetBuckets, mergeAssetPolicy, normalizeAssetPolicy, snapshotEqual, type AssetSnapshot } from "../../../lib/assetStorageSettings";

type Mode = "inherit" | "disabled" | "custom";
type Bucket = { id: string; name: string; status: string; visibility?: "public" | "private" };
type Model = { id: string; name: string };
export type AssetCall = (path: string, init?: RequestInit) => Promise<any>;

export default function AssetStorageSettings({ call, keyId, keyName, onClose, onSaved }: {
  call: AssetCall; keyId?: string; keyName?: string; onClose: () => void; onSaved?: (policy: AssetPolicy) => void;
}) {
  const [policy, setPolicy] = useState<AssetPolicy>(defaultAssetPolicy);
  const [mode, setMode] = useState<Mode>("inherit");
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const path = "/v1/buckets/asset-storage" + (keyId ? "/keys/" + encodeURIComponent(keyId) : "");
  const epoch = useRef(0);
  const baseline = useRef<AssetSnapshot | null>(null);
  const saving = useRef(false);
  const readSnapshot = useCallback((saved: any): AssetSnapshot => ({ mode: keyId ? saved.mode || "inherit" : "custom", policy: saved.policy || defaultAssetPolicy() }), [keyId]);
  useEffect(() => {
    const seq = ++epoch.current;
    baseline.current = null;
    saving.current = false;
    setReady(false); setBusy(false); setMessage("");
    async function load() {
      try {
        const [saved, catalog] = await Promise.all([call(path), call("/v1/models")]);
        const entries = Array.isArray(catalog?.data) ? catalog.data : Array.isArray(catalog) ? catalog : null;
        if (!entries) throw new Error("Invalid model catalog returned by server.");
        const list = await loadAssetBuckets(call, () => seq === epoch.current);
        if (seq !== epoch.current) return;
        const snapshot = readSnapshot(saved);
        baseline.current = snapshot;
        setMode(snapshot.mode);
        setPolicy(snapshot.policy);
        setBuckets(list);
        setModels(entries.filter((m: any) => typeof m.id === "string").map((m: any) => ({ id: m.id, name: m.name || m.id })));
        setReady(true);
      } catch (e) {
        if (seq === epoch.current) setMessage(e instanceof Error ? e.message : "Unable to load asset storage settings.");
      }
    }
    void load();
    return () => { ++epoch.current; };
  }, [call, path, retry, readSnapshot]);
  const save = async () => {
    const base = baseline.current;
    if (!ready || busy || saving.current || !base) return;
    const seq = epoch.current;
    saving.current = true;
    setBusy(true); setMessage("");
    try {
      const draft: AssetSnapshot = { mode: keyId ? mode : "custom", policy: (!keyId || mode === "custom") ? normalizeAssetPolicy(policy, buckets) : base.policy };
      const latest = readSnapshot(await call(path));
      if (seq !== epoch.current) return;
      const merged = mergeAssetPolicy(base, draft, latest);
      if (!snapshotEqual(merged, latest)) {
        const nextPolicy = merged.mode === "custom" ? normalizeAssetPolicy(merged.policy, buckets) : null;
        const saved = await call(path, { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(keyId ? { mode: merged.mode, policy: nextPolicy } : { policy: nextPolicy }) });
        if (seq !== epoch.current) return;
        baseline.current = readSnapshot(saved);
      } else baseline.current = latest;
      setMode(baseline.current.mode);
      setPolicy(baseline.current.policy);
      onSaved?.(baseline.current.policy);
      onClose();
    } catch (e) {
      if (seq === epoch.current) setMessage(e instanceof Error ? e.message : "Could not save settings.");
    } finally {
      if (seq === epoch.current) { saving.current = false; setBusy(false); }
    }
  };
  const footer = <div className={ui.footer}>
    <button type="button" className="ghost" onClick={onClose} disabled={busy}>Cancel</button>
    <button type="button" className={ui.save} disabled={!ready || busy} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</button>
  </div>;
  return <BucketDialog compact title={keyId ? "API key asset storage" : "Asset storage"}
    description={keyId ? keyName : "Configure automatic storage for generated media."}
    onClose={onClose} busy={busy} footer={footer}>
    <div className={ui.form}>
      {!ready ? message ? <div className={ui.loadError}><p role="alert">{message}</p><button type="button" className="ghost" onClick={() => setRetry(x => x + 1)}>Retry</button></div> : <LoadingState label="Loading settings" compact/> : <>
        {keyId && <label className={ui.field}>Policy
          <select disabled={busy} value={mode} onChange={e => setMode(e.target.value as Mode)}>
            <option value="inherit">Inherit workspace settings</option><option value="disabled">Disabled</option><option value="custom">Custom settings</option>
          </select>
        </label>}
        {(!keyId || mode === "custom") && <AssetStorageEditor value={policy} onChange={setPolicy} buckets={buckets} models={models} disabled={busy}/>}
        {keyId && mode === "inherit" && <p className={ui.hint}>Uses the current workspace asset storage policy.</p>}
        {keyId && mode === "disabled" && <p className={ui.hint}>This API key will not automatically store generated assets.</p>}
        {message && <p className={ui.error} role="alert">{message}</p>}
      </>}
    </div>
  </BucketDialog>;
}

export function useAssetCall(apiBase: string, token?: string, org?: string): AssetCall {
  return useCallback(async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", "Bearer " + token);
    if (org && path.startsWith("/v1/buckets")) headers.set("X-InferencePort-Org", org);
    const response = await fetch(apiBase.replace(/\/$/, "") + path, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(30000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(errorMessage(data, "Request failed (HTTP " + response.status + ")."));
    return data;
  }, [apiBase, token, org]);
}
