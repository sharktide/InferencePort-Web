"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "../../Icon";
import LoadingState from "../LoadingState";
import BucketDialog from "./BucketDialog";
import type { AssetCall } from "./AssetStorageSettings";
import ui from "./AssetStorage.module.css";

const path = "/v1/asset-conversion";
const formats = {
  original: "Original (no conversion)",
  webp: "WebP",
  avif: "AVIF",
  png: "PNG",
  jpeg: "JPEG",
} as const;
type Format = keyof typeof formats;
function readFormat(data: any): Format {
  if (typeof data?.format !== "string" || !Object.prototype.hasOwnProperty.call(formats, data.format)) {
    throw new Error("Invalid conversion setting returned by the server.");
  }
  return data.format as Format;
}

export default function AssetConversionSettings({ call }: { call: AssetCall }) {
  const [saved, setSaved] = useState<Format | null>(null);
  const [draft, setDraft] = useState<Format>("original");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const epoch = useRef(0);
  const saving = useRef(false);

  useEffect(() => {
    const current = ++epoch.current;
    setSaved(null); setError(""); setBusy(false); setOpen(false); saving.current = false;
    call(path).then(readFormat).then(format => {
      if (current === epoch.current) setSaved(format);
    }).catch(e => {
      if (current === epoch.current) setError(e instanceof Error ? e.message : "Unable to load conversion settings.");
    });
    return () => { ++epoch.current; };
  }, [call, retry]);

  async function save() {
    if (saving.current || saved === null) return;
    const current = epoch.current;
    saving.current = true; setBusy(true); setError("");
    try {
      const format = readFormat(await call(path, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: draft }),
      }));
      if (current !== epoch.current) return;
      setSaved(format); setOpen(false);
    } catch (e) {
      if (current === epoch.current) setError(e instanceof Error ? e.message : "Unable to save conversion settings.");
    } finally {
      if (current === epoch.current) { saving.current = false; setBusy(false); }
    }
  }

  return <>
    <div className={ui.settingRow}>
      <div className={ui.settingIcon}><Icon name="cube" size={22}/></div>
      <div className={ui.settingCopy}>
        <strong>Automatic image conversion</strong>
        <p>Automatically convert generated and edited static images to a preferred format. Video, audio and 3D assets are unchanged.</p>
        {saved !== null && <span className={ui.policyState}><span data-enabled={saved !== "original"}/>{formats[saved]}</span>}
        {!open && error && <p className={ui.error} role="alert">{error}</p>}
      </div>
      {saved !== null ? <button type="button" className="ghost" onClick={() => { setDraft(saved); setError(""); setOpen(true); }}>Configure</button>
        : error ? <button type="button" className="ghost" onClick={() => setRetry(x => x + 1)}>Retry</button> : <LoadingState label="Loading" compact/>}
    </div>
    {open && <BucketDialog compact title="Automatic image conversion"
      description="Set the default output format for generated and edited images in this workspace." busy={busy} onClose={() => { setOpen(false); setError(""); }}
      footer={<div className={ui.footer}>
        <button type="button" className="ghost" disabled={busy} onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
        <button type="button" className={ui.save} disabled={busy || saved === draft} onClick={() => void save()}>{busy ? "Saving…" : "Save changes"}</button>
      </div>}>
      <div className={ui.form}>
        <label className={ui.field}>Default image format
          <select value={draft} disabled={busy} onChange={e => setDraft(e.target.value as Format)}>
            {Object.entries(formats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p className={ui.hint}>{draft === "original" ? "Keep the model’s native output." : draft === "jpeg" ? "JPEG is lossy and replaces transparency with white." : draft === "png" ? "PNG preserves image quality and transparency." : "Useful for smaller files; preserves transparency using lossy compression."}</p>
        <p className={ui.hint}>Image-only: applies to static Pay-to-Go image generations and edits, including assets saved to Buckets. Video, audio, 3D, vector and animated outputs are unchanged.</p>
        <p className={ui.hint}>Override per request using <code>asset_format</code>. If conversion fails, the original image is returned.</p>
        {error && <p className={ui.error} role="alert">{error}</p>}
      </div>
    </BucketDialog>}
  </>;
}
