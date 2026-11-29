"use client";
import { useState, type ReactNode } from "react";
import Icon, { type IconName } from "../../Icon";
import ui from "./AssetStorage.module.css";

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
const media: { id: string; label: string; icon: IconName }[] = [
  { id: "image", label: "Images", icon: "image" }, { id: "video", label: "Video", icon: "video" },
  { id: "audio", label: "Audio", icon: "music" }, { id: "3d", label: "3D assets", icon: "cube" },
];
const lifetimes = [{ value: 900, label: "15 minutes" }, { value: 3600, label: "1 hour" }, { value: 86400, label: "24 hours" }, { value: 604800, label: "7 days" }];

function Toggle({ title, description, checked, onChange }: {
  title: string; description?: ReactNode; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return <label className={ui.toggleRow}>
    <span className={ui.toggleCopy}><strong>{title}</strong>{description && <span>{description}</span>}</span>
    <span className={ui.switch}><input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)}/><span aria-hidden="true" className={ui.track}/></span>
  </label>;
}

export default function AssetStorageEditor({ value, onChange, buckets, models, disabled = false }: {
  value: AssetPolicy; onChange: (value: AssetPolicy) => void;
  buckets: Bucket[]; models: { id: string; name: string }[]; disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [customLifetime, setCustomLifetime] = useState(false);
  const patch = (changes: Partial<AssetPolicy>) => onChange({ ...value, ...changes });
  const bucket = buckets.find(b => b.id === value.bucket_id);
  const knownLifetime = lifetimes.some(t => t.value === value.expires_in);
  const modelChoices = [...new Map([...value.models.map(id => ({ id, name: id })), ...models].map(m => [m.id, m])).values()];
  const query = search.trim().toLowerCase();
  const filtered = modelChoices.filter(m => m.name.toLowerCase().includes(query) || m.id.toLowerCase().includes(query));
  return <fieldset disabled={disabled} className={ui.editor}>
    <Toggle title="Save generated assets" description="Automatically copy supported media outputs to a destination bucket." checked={value.enabled} onChange={enabled => patch({ enabled })}/>
    {value.enabled && <>
      <div className={ui.section}>
        <label className={ui.field}>Destination bucket
          <select value={value.bucket_id ?? ""} onChange={e => patch({ bucket_id: e.target.value || null })}>
            <option value="">Select a bucket</option>
            {buckets.filter(b => b.status === "active" || b.id === value.bucket_id).map(b => <option key={b.id} value={b.id} disabled={b.status !== "active"}>{b.name}</option>)}
          </select>
        </label>
        {!buckets.some(b => b.status === "active") && <p className={ui.hint}>Create a bucket in this workspace before enabling storage.</p>}
        {bucket && <div className={ui.access}>
          <div className={ui.accessHead}><Icon name={bucket.visibility === "public" ? "link" : "lock-simple"} size={17}/><strong>{bucket.visibility === "public" ? "Public access" : "Private access"}</strong><span>Inherited from bucket</span></div>
          <p>{bucket.visibility === "public" ? "Public download links do not expire while the object and public access remain available." : "Assets remain stored indefinitely unless deleted or expired by lifecycle rules. Only the signed download link expires. Authorized users can generate a new link."}</p>
          {bucket.visibility !== "public" && <label className={ui.field}>Download link lifetime
            <select value={customLifetime || !knownLifetime ? "custom" : String(value.expires_in)} onChange={e => {
              if (e.target.value === "custom") setCustomLifetime(true);
              else { setCustomLifetime(false); patch({ expires_in: Number(e.target.value) }); }
            }}>
              {lifetimes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}<option value="custom">Custom</option>
            </select>
          </label>}
          {bucket.visibility !== "public" && (customLifetime || !knownLifetime) && <label className={ui.field}>Lifetime (seconds)<input type="number" min={60} max={604800} step={1} value={value.expires_in} onChange={e => patch({ expires_in: Number(e.target.value) })}/></label>}
        </div>}
      </div>
      <div className={ui.section}>
        <div className={ui.sectionTitle}>Media types</div>
        <div className={ui.mediaGrid}>{media.map(m => {
          const selected = value.modalities.includes(m.id);
          return <button key={m.id} type="button" aria-pressed={selected} className={ui.mediaChip} onClick={() => patch({ modalities: selected ? value.modalities.filter(x => x !== m.id) : [...value.modalities, m.id] })}>
            <Icon name={m.icon} size={18}/><span>{m.label}</span>{selected && <Icon name="check" size={15}/>}
          </button>;
        })}</div>
      </div>
      <details className={ui.advanced}>
        <summary>Advanced settings <span aria-hidden="true" className={ui.chevron}/></summary>
        <div className={ui.advancedBody}>
          <label className={ui.field}>Model filtering
            <select value={value.model_mode} onChange={e => patch({ model_mode: e.target.value as AssetPolicy["model_mode"] })}>
              <option value="all">All supported models</option><option value="include">Only selected models</option><option value="exclude">All except selected models</option>
            </select>
          </label>
          {value.model_mode !== "all" && <div className={ui.modelPicker}>
            <label className={ui.field}>Find models<input type="search" placeholder="Search model names or IDs" value={search} onChange={e => setSearch(e.target.value)}/></label>
            <span className={ui.hint}>{value.models.length} selected</span>
            <div className={ui.modelList} role="group" aria-label="Models">
              {filtered.map(m => <label className={ui.modelOption} key={m.id}><input type="checkbox" checked={value.models.includes(m.id)} onChange={e => patch({ models: e.target.checked ? [...value.models, m.id] : value.models.filter(x => x !== m.id) })}/><span>{m.name}<small>{m.name !== m.id ? m.id : ""}</small></span></label>)}
              {!filtered.length && <p className={ui.hint}>No matching models.</p>}
            </div>
          </div>}
          <label className={ui.field}>Object key prefix<input value={value.prefix} maxLength={512} onChange={e => patch({ prefix: e.target.value })}/></label>
          <Toggle title="Organize by modality and date" description="Group outputs into media-type and date folders." checked={value.organize} onChange={organize => patch({ organize })}/>
          <Toggle title="Allow per-request overrides" description="Subject to workspace policy." checked={value.allow_request_overrides} onChange={allow_request_overrides => patch({ allow_request_overrides })}/>
        </div>
      </details>
      <p className={ui.hint}>Standard Buckets storage and transfer charges apply.</p>
    </>}
  </fieldset>;
}
