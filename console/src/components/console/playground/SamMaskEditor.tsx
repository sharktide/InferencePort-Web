"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import shared from "./Playground.module.css";
import styles from "./ThreeDStudio.module.css";

type MaskInput = { source: string; image: string; mask: string; thumb: string };

export const SAM_UPLOAD_LIMIT = 5 * 1024 * 1024;
const MAX_ORIGINAL_PIXELS = 16_777_216;
const MAX_ORIGINAL_EDGE = 8192;

function checkOriginal(img: HTMLImageElement) {
  if (img.naturalWidth > MAX_ORIGINAL_EDGE || img.naturalHeight > MAX_ORIGINAL_EDGE ||
      img.naturalWidth * img.naturalHeight > MAX_ORIGINAL_PIXELS) {
    throw new Error("Image exceeds 8192 pixels per side or 16 megapixels. Resize before uploading.");
  }
}

function checkEncoded(src: string) {
  const encoded = src.split(",")[1] || "";
  const bytes = Math.floor(encoded.length * 3 / 4) - (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0);
  if (bytes > SAM_UPLOAD_LIMIT) throw new Error("Prepared image or mask exceeds 5 MiB.");
}

function decode(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Unable to read image. For remote images, use a CORS-enabled URL or upload the file."));
    if (/^https?:/i.test(src)) image.crossOrigin = "anonymous";
    image.src = src;
  });
}

export default function SamMaskEditor({ source, onChange }: {
  source: string;
  onChange: (input: MaskInput | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const history = useRef<ImageData[]>([]);
  const uploadVersion = useRef(0);
  const [image, setImage] = useState("");
  const thumb = useRef("");
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [brush, setBrush] = useState(24);
  const [erase, setErase] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [undoCount, setUndoCount] = useState(0);

  useEffect(() => {
    let alive = true;
    onChange(null);
    setBusy(true);
    decode(source).then((img) => {
      if (!alive) return;
      checkOriginal(img);
      const scale = Math.min(1, 1536 / Math.max(img.naturalWidth, img.naturalHeight));
      const width = Math.round(img.naturalWidth * scale);
      const height = Math.round(img.naturalHeight * scale);
      if (width < 256 || height < 256) throw new Error("The prepared source must be at least 256 × 256 pixels.");
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("Canvas is unavailable.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const prepared = c.toDataURL("image/jpeg", 0.95);
      checkEncoded(prepared);
      setImage(prepared);
      const preview = document.createElement("canvas");
      preview.width = Math.max(1, Math.round(width * 160 / Math.max(width, height)));
      preview.height = Math.max(1, Math.round(height * 160 / Math.max(width, height)));
      preview.getContext("2d")?.drawImage(c, 0, 0, preview.width, preview.height);
      thumb.current = preview.toDataURL("image/jpeg", 0.8);
      setSize({ width, height });
      setBusy(false);
    }).catch((e: Error) => {
      if (alive) { setError(e.message); setBusy(false); }
    });
    return () => { alive = false; uploadVersion.current++; };
  }, [source, onChange]);

  const context = () => canvas.current?.getContext("2d");
  const snapshot = () => {
    const ctx = context();
    if (!ctx) return;
    history.current.push(ctx.getImageData(0, 0, size.width, size.height));
    if (history.current.length > 8) history.current.shift();
    setUndoCount(history.current.length);
  };
  const publish = () => {
    const ctx = context();
    if (!ctx || !image) return;
    const pixels = ctx.getImageData(0, 0, size.width, size.height);
    const output = document.createElement("canvas");
    output.width = size.width;
    output.height = size.height;
    const out = output.getContext("2d");
    if (!out) return;
    let selected = false;
    for (let i = 0; i < pixels.data.length; i += 4) {
      const v = pixels.data[i + 3] >= 128 ? 255 : 0;
      selected ||= v === 255;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
      pixels.data[i + 3] = 255;
    }
    out.putImageData(pixels, 0, 0);
    const mask = output.toDataURL("image/png");
    try {
      checkEncoded(mask);
      onChange(selected ? { source, image, mask, thumb: thumb.current } : null);
    } catch (e) {
      onChange(null);
      setError(e instanceof Error ? e.message : "Mask is too large.");
    }
  };
  const paint = (e: PointerEvent<HTMLCanvasElement>) => {
    const ctx = context();
    if (!ctx) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) * size.width / rect.width;
    const y = (e.clientY - rect.top) * size.height / rect.height;
    const radius = brush * size.width / rect.width / 2;
    ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
    ctx.fillStyle = ctx.strokeStyle = "#ffce32";
    ctx.lineWidth = radius * 2;
    ctx.lineCap = "round";
    if (last.current) {
      ctx.beginPath();
      ctx.moveTo(last.current.x, last.current.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    last.current = { x, y };
  };
  const finish = (e: PointerEvent<HTMLCanvasElement>) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    last.current = null;
    publish();
  };
  const upload = async (file: File) => {
    if (pointer.current !== null || busy) return;
    if (file.size > SAM_UPLOAD_LIMIT) { setError("Mask upload must be at most 5 MiB."); return; }
    if (file.type !== "image/png" && file.type !== "image/jpeg") { setError("Upload a PNG or JPEG mask."); return; }
    const version = ++uploadVersion.current;
    setError("");
    setBusy(true);
    onChange(null);
    const url = URL.createObjectURL(file);
    try {
      const mask = await decode(url);
      if (version !== uploadVersion.current) return;
      checkOriginal(mask);
      const original = await decode(source);
      if (version !== uploadVersion.current) return;
      if (!((mask.naturalWidth === original.naturalWidth && mask.naturalHeight === original.naturalHeight) ||
        (mask.naturalWidth === size.width && mask.naturalHeight === size.height))) {
        throw new Error("Mask dimensions must match the original or prepared source image.");
      }
      const temp = document.createElement("canvas");
      temp.width = size.width;
      temp.height = size.height;
      const t = temp.getContext("2d");
      const ctx = context();
      if (!t || !ctx) throw new Error("Canvas is unavailable.");
      t.imageSmoothingEnabled = false;
      t.drawImage(mask, 0, 0, size.width, size.height);
      const pixels = t.getImageData(0, 0, size.width, size.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const selected = pixels.data[i + 3] >= 128 && (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3 >= 128;
        pixels.data[i] = 255; pixels.data[i + 1] = 206; pixels.data[i + 2] = 50;
        pixels.data[i + 3] = selected ? 255 : 0;
      }
      snapshot();
      ctx.putImageData(pixels, 0, 0);
      publish();
    } catch (e) {
      if (version === uploadVersion.current) { setError(e instanceof Error ? e.message : "Could not load mask."); publish(); }
    } finally {
      URL.revokeObjectURL(url);
      if (version === uploadVersion.current) setBusy(false);
    }
  };

  return (
    <section className={styles.maskEditor} aria-label="Object mask editor">
      <strong>Object mask</strong>
      <p className={shared.hint}>Paint the object or upload a black-and-white mask (5 MiB max). White selects the object. The prepared image and mask must be 256–1536 pixels per side.</p>
      {image && <>
        <div className={styles.maskToolbar}>
          <button type="button" aria-pressed={!erase} onClick={() => setErase(false)}>Brush</button>
          <button type="button" aria-pressed={erase} onClick={() => setErase(true)}>Eraser</button>
          <label>Size <input type="range" min={4} max={100} value={brush} onChange={(e) => setBrush(Number(e.target.value))} /></label>
          <button type="button" disabled={busy || !undoCount} onClick={() => {
            if (pointer.current !== null) return;
            const previous = history.current.pop();
            if (previous) context()?.putImageData(previous, 0, 0);
            setUndoCount(history.current.length); publish();
          }}>Undo</button>
          <button type="button" disabled={busy} onClick={() => {
            if (pointer.current !== null) return;
            snapshot(); context()?.clearRect(0, 0, size.width, size.height); publish();
          }}>Clear</button>
          <label>Upload mask <input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={(e) => {
            const file = e.target.files?.[0]; e.target.value = ""; if (file) void upload(file);
          }} /></label>
        </div>
        <div className={styles.maskSurface}>
          <img src={image} alt="Reference image for mask painting" draggable={false} />
          <canvas ref={canvas} width={size.width} height={size.height} aria-label="Paint object selection"
            onPointerDown={(e) => {
              if (busy || pointer.current !== null || e.button !== 0) return;
              e.preventDefault(); snapshot(); onChange(null);
              pointer.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId); paint(e);
            }}
            onPointerMove={(e) => { if (pointer.current === e.pointerId) paint(e); }}
            onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
        </div>
      </>}
      {busy && <p role="status" className={shared.hint}>Preparing image…</p>}
      {error && <p role="alert" className={styles.jobError}>{error}</p>}
    </section>
  );
}
