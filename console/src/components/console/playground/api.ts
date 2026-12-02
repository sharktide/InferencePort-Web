import type { StudioProps } from "./types";

export function bearer(session: any): Record<string, string> {
  return { Authorization: `Bearer ${session?.access_token}` };
}

export function jsonHeaders(session: any): Record<string, string> {
  return { "Content-Type": "application/json", ...bearer(session) };
}

/** Pull a human message out of any error body the API returns. */
export function errorMessage(body: any, fallback: string): string {
  if (!body) return fallback;
  if (typeof body === "string") return body.slice(0, 500) || fallback;
  const e = body.detail ?? body.error ?? body.message;
  if (typeof e === "string") return e;
  if (e && typeof e === "object") return e.message || JSON.stringify(e).slice(0, 500);
  return fallback;
}

/** fetch + JSON with API error unwrapping. Throws Error(message). */
export async function apiJson(p: Pick<StudioProps, "apiBase">, path: string, init: RequestInit = {}, signal?: AbortSignal) {
  const r = await fetch(`${p.apiBase}${path}`, { ...init, signal });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(errorMessage(d, `HTTP ${r.status}`));
  return { data: d, headers: r.headers };
}

/** Throws a clean Error for a non-ok Response, whatever the body type. */
export async function assertOk(r: Response): Promise<Response> {
  if (r.ok) return r;
  const text = await r.text().catch(() => "");
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* raw text */ }
  throw new Error(errorMessage(body, `HTTP ${r.status}`));
}

/* ---------- Chat completion streaming ---------- */

export interface ChatDelta {
  content?: string;
  reasoning?: string;
}

export interface ChatUsage {
  promptTokens?: number;
  completionTokens?: number;
}

export const INTERRUPTED_STREAM_MESSAGE =
  "The connection ended before the response finished. The partial reply was kept.";

/**
 * A stream that stopped before the provider finished: transport EOF without the
 * terminal marker, or a read failure. `usage` carries only counts the provider
 * actually confirmed, so callers can show real usage but never an estimate.
 */
export class InterruptedStreamError extends Error {
  readonly usage: ChatUsage;
  constructor(message: string, usage: ChatUsage = {}, options?: ErrorOptions) {
    super(message, options);
    this.name = "InterruptedStreamError";
    this.usage = usage;
  }
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map((part: { text?: unknown }) => (typeof part?.text === "string" ? part.text : "")).join("");
  return "";
}

function usageOf(usage: { prompt_tokens?: number; completion_tokens?: number } | undefined): ChatUsage {
  return { promptTokens: usage?.prompt_tokens, completionTokens: usage?.completion_tokens };
}

/**
 * POSTs a chat completion and reports deltas. Handles SSE and plain JSON responses.
 *
 * SSE contract (OpenAI-compatible, shared by /v1 and /gen): one `data:` line per
 * chunk, an optional `finish_reason` on the final choice chunk, an optional usage
 * chunk, and the terminal `data: [DONE]`. P2G additionally sends an
 * `event: payg-usage` frame with its token counts. Completion is tracked explicitly:
 * EOF without [DONE] or a finish_reason is an interrupted stream, never a success.
 */
export async function requestChatCompletion(
  url: string,
  session: any,
  payload: unknown,
  signal: AbortSignal,
  onDelta: (delta: ChatDelta) => void,
): Promise<ChatUsage> {
  const r = await fetch(url, { method: "POST", headers: jsonHeaders(session), body: JSON.stringify(payload), signal });
  await assertOk(r);

  const usage: ChatUsage = {};
  const contentType = r.headers.get("content-type") ?? "";

  /* Ordinary JSON completion: unchanged behaviour. */
  if (!contentType.includes("text/event-stream")) {
    const d = await r.json().catch(() => ({}));
    const message = d?.choices?.[0]?.message ?? {};
    const content = textOf(message.content);
    const reasoning = message.reasoning_content ?? message.reasoning;
    if (content) onDelta({ content });
    if (typeof reasoning === "string" && reasoning) onDelta({ reasoning });
    return usageOf(d?.usage);
  }

  if (!r.body) throw new InterruptedStreamError("The server returned an empty response.");

  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawDone = false;
  let sawFinishReason = false;
  let eventName = "";

  /* Returns true only for the terminal marker. Handles one `data:` payload per line. */
  const handleLine = (raw: string): boolean => {
    const line = raw.replace(/\r$/, "");
    if (!line) {
      eventName = "";
      return false;
    }
    if (line.startsWith(":")) return false; /* SSE comment / keep-alive */
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
      return false;
    }
    if (!line.startsWith("data:")) return false; /* id: and retry: are not needed here */
    const data = line.slice(5).trim();
    if (!data) return false;
    if (data === "[DONE]") {
      sawDone = true;
      return true;
    }

    let event: any;
    try {
      event = JSON.parse(data);
    } catch {
      return false; /* a partial or non-JSON frame is not a completion signal */
    }

    /* An explicit error frame ends the stream; keep the provider's message. */
    if (eventName === "error" || event?.error) {
      const error = event?.error;
      throw new Error(typeof error === "string" ? error : error?.message || "The stream failed.");
    }

    /* P2G sends its token counts in a separate payg-usage event. */
    if (eventName === "payg-usage" || event?.payg_output_tokens !== undefined) {
      if (typeof event?.payg_input_tokens === "number") usage.promptTokens = event.payg_input_tokens;
      if (typeof event?.payg_output_tokens === "number") usage.completionTokens = event.payg_output_tokens;
    }

    const choice = event?.choices?.[0];
    const delta = choice?.delta ?? {};
    const content = textOf(delta.content);
    if (content) onDelta({ content });
    const reasoning = delta.reasoning_content ?? delta.reasoning;
    if (typeof reasoning === "string" && reasoning) onDelta({ reasoning });
    if (event?.usage) Object.assign(usage, usageOf(event.usage));
    if (typeof choice?.finish_reason === "string" && choice.finish_reason) sawFinishReason = true;

    eventName = "";
    return false;
  };

  /* A user abort is rethrown untouched; anything else becomes an interruption. */
  const interrupted = (cause: unknown) =>
    signal.aborted ? cause : new InterruptedStreamError(INTERRUPTED_STREAM_MESSAGE, { ...usage }, { cause });

  try {
    for (;;) {
      let done: boolean;
      let value: Uint8Array | undefined;
      try {
        const chunk = await reader.read();
        done = chunk.done;
        value = chunk.value;
      } catch (error) {
        throw interrupted(error);
      }
      if (done) break;
      if (value) buffer += decoder.decode(value, { stream: true });

      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (handleLine(line)) return usage;
        newline = buffer.indexOf("\n");
      }
    }

    /* Flush the decoder and a final frame that arrived without a trailing newline. */
    buffer += decoder.decode();
    if (buffer && handleLine(buffer)) return usage;
    if (sawDone || sawFinishReason) return usage;

    throw new InterruptedStreamError(INTERRUPTED_STREAM_MESSAGE, { ...usage });
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* The stream may already be closed or errored. */
    }
    try {
      reader.releaseLock();
    } catch {
      /* Already released. */
    }
  }
}

export function fileToDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error("Could not read file"));
    fr.readAsDataURL(file);
  });
}

export function b64ToBlobUrl(b64: string, type = "application/octet-stream"): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type }));
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(",");
  const type = /data:([^;]+)/.exec(head)?.[1] || "application/octet-stream";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export function downloadHref(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
