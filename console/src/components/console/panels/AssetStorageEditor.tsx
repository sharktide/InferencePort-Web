"use client";

import ui from "./BucketsPanel.module.css";

export type AssetPolicy = {
  enabled: boolean; bucket_id: string | null; modalities: string[];
  model_mode: "all" | "include" | "exclude"; models: string[];
  prefix: string; organize: boolean; expires_in: number;
  allow_request_overrides: boolean;
};
export const defaultAssetPolicy = (): AssetPolicy => ({
  enabled: false, bucket_id: null, modalities: ["image", "video", "audio", "3d"],
  model_mode: "all", models: [], prefix: "generated/", organize: true,
  expires_in: 86400, allow_request_overrides: true,
});
type Bucket = { id: string; name: string; visibility?: "public" | "private"; status: string };
export default function AssetStorageEditor({ value, onChange, buckets, models, disabled = false }: {
  value: AssetPolicy; onChange: (value: AssetPolicy) => void;
  buckets: Bucket[]; models: { id: string; name: string }[]; disabled?: boolean;
}) {
  const patch = (changes: Partial<AssetPolicy>) => onChange({ ...value, ...changes });
  const bucket = buckets.find(b => b.id === value.bucket_id);
  return <fieldset disabled={disabled} className={ui.settingsForm}>
    <legend>Asset storage</legend>
    <label className={ui.checkbox}><input type="checkbox" checked={value.enabled} onChange={e => patch({ enabled: e.target.checked })}/> Save generated assets to Buckets</label>
    {value.enabled && <>
      <label>Destination bucket <select required value={value.bucket_id ?? ""} onChange={e => patch({ bucket_id: e.target.value || null })}>
        <option value="">Select a bucket</option>
        {buckets.filter(b => b.status === "active" || b.id === value.bucket_id).map(b => <option key={b.id} value={b.id} disabled={b.status !== "active"}>{b.name}</option>)}
      </select></label>
      {bucket && <><p>Bucket access: {bucket.visibility === "public" ? "Public" : "Private"} (inherited)</p>
        {bucket.visibility === "public" ? <p>Public download URLs do not expire while the object and public access remain available. Bucket policy may restrict downloads.</p> : <>
          <p>Assets remain stored indefinitely unless deleted or expired by lifecycle rules. Only the presigned download URL expires; authorized users can generate a fresh link.</p>
          <label>Presigned URL lifetime (seconds) <input type="number" min={60} max={604800} required value={value.expires_in} onChange={e => patch({ expires_in: Number(e.target.value) })}/></label>
        </>}
      </>}
      <p>Media types</p>
      {["image", "video", "audio", "3d"].map(m => <label key={m} className={ui.checkbox}><input type="checkbox" checked={value.modalities.includes(m)} onChange={e => patch({ modalities: e.target.checked ? [...value.modalities, m] : value.modalities.filter(x => x !== m) })}/>{m}</label>)}
      <details><summary>Advanced settings</summary>
        <label>Model filtering <select value={value.model_mode} onChange={e => patch({ model_mode: e.target.value as AssetPolicy["model_mode"] })}><option value="all">All supported models</option><option value="include">Only selected models</option><option value="exclude">All except selected models</option></select></label>
        {value.model_mode !== "all" && <label>Models <select multiple required value={value.models} onChange={e => patch({ models: Array.from(e.target.selectedOptions, o => o.value) })}>{models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
        <label>Object key prefix <input value={value.prefix} maxLength={512} onChange={e => patch({ prefix: e.target.value })}/></label>
        <label className={ui.checkbox}><input type="checkbox" checked={value.organize} onChange={e => patch({ organize: e.target.checked })}/> Organize by modality and date</label>
        <label className={ui.checkbox}><input type="checkbox" checked={value.allow_request_overrides} onChange={e => patch({ allow_request_overrides: e.target.checked })}/> Allow per-request overrides (subject to workspace policy)</label>
      </details>
      <p>Standard Buckets storage and transfer charges apply.</p>
    </>}
  </fieldset>;
}
