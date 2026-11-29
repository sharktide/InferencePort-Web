"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import AssetStorageEditor, { defaultAssetPolicy, type AssetPolicy } from "./AssetStorageEditor";
import ui from "./BucketsPanel.module.css";

type Mode = "inherit" | "disabled" | "custom";
type Bucket = { id: string; name: string; status: string; visibility?: "public" | "private" };
type Model = { id: string; name: string };
export type AssetCall = (path: string, init?: RequestInit) => Promise<any>;

export default function AssetStorageSettings({ call, keyId, onClose }: {
  call: AssetCall; keyId?: string; onClose?: () => void;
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
  useEffect(() => {
    const seq = ++epoch.current;
    setReady(false); setBusy(false); setMessage("");
    async function load() {
      try {
        const [saved, catalog] = await Promise.all([call(path), call("/v1/models").catch(() => ({ data: [] }))]);
        const list: Bucket[] = [];
        let token: string | null = null;
        do {
          const q: URLSearchParams = new URLSearchParams({ limit: "1000" });
          if (token) q.set("continuation_token", token);
          const page = await call("/v1/buckets?" + q.toString());
          if (seq !== epoch.current) return;
          list.push(...page.buckets);
          token = page.continuation_token || null;
        } while (token);
        const entries = Array.isArray(catalog.data) ? catalog.data : Array.isArray(catalog) ? catalog : [];
        if (seq !== epoch.current) return;
        setMode(saved.mode || "inherit");
        setPolicy(saved.policy || defaultAssetPolicy());
        setBuckets(list);
        setModels(entries.filter((m: any) => typeof m.id === "string").map((m: any) => ({ id: m.id, name: m.name || m.id })));
        setReady(true);
      } catch (e) {
        if (seq === epoch.current) setMessage(e instanceof Error ? e.message : "Unable to load asset storage settings.");
      }
    }
    void load();
    return () => { ++epoch.current; };
  }, [call, path, retry]);
  const save = async () => {
    if (!ready || busy) return;
    if ((!keyId || mode === "custom") && policy.enabled && !buckets.some(b => b.id === policy.bucket_id && b.status === "active")) {
      setMessage("Select a writable bucket."); return;
    }
    if ((!keyId || mode === "custom") && policy.model_mode !== "all" && !policy.models.length) {
      setMessage("Select at least one model."); return;
    }
    const seq = epoch.current;
    setBusy(true); setMessage("");
    try {
      await call(path, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(keyId ? { mode, policy: mode === "custom" ? policy : null } : { policy }) });
      if (seq === epoch.current) setMessage("Asset storage settings saved.");
    } catch (e) {
      if (seq === epoch.current) setMessage(e instanceof Error ? e.message : "Could not save settings.");
    } finally { if (seq === epoch.current) setBusy(false); }
  };
  return <div className={ui.modalSection}>
    {!ready ? <><p role="status">{message || "Loading asset storage settings…"}</p>{message && <button type="button" onClick={() => setRetry(x => x + 1)}>Retry</button>}</> : <>
      {keyId && <label>Asset storage policy <select disabled={busy} value={mode} onChange={e => setMode(e.target.value as Mode)}>
        <option value="inherit">Inherit workspace settings</option><option value="disabled">Disable asset storage</option><option value="custom">Custom asset storage settings</option>
      </select></label>}
      {(!keyId || mode === "custom") && <AssetStorageEditor value={policy} onChange={setPolicy} buckets={buckets} models={models} disabled={busy}/>}
      {keyId && mode === "inherit" && <p>Uses the current workspace asset storage policy.</p>}
      {keyId && mode === "disabled" && <p>Automatic asset storage is disabled for this API key.</p>}
      <div className={ui.dialogActions}><button type="button" className={ui.primaryAction} disabled={busy} onClick={() => void save()}>Save asset storage settings</button></div>
      {message && <p role="status">{message}</p>}
    </>}
    {onClose && <button type="button" disabled={busy} onClick={onClose}>Close</button>}
  </div>;
}

export function useAssetCall(apiBase: string, token?: string, org?: string): AssetCall {
  return useCallback(async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", "Bearer " + token);
    if (org && path.startsWith("/v1/buckets")) headers.set("X-InferencePort-Org", org);
    const response = await fetch(apiBase.replace(/\/$/, "") + path, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(30000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Request failed (HTTP " + response.status + ").");
    return data;
  }, [apiBase, token, org]);
}
