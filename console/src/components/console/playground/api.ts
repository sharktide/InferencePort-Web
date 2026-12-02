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

export const STALLED_STREAM_MESSAGE =
  "The response stopped sending data, so the request was ended. The partial reply was kept.";

/** How long a read may take before the stream is treated as stalled. */
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
/**
 * After a finish_reason the reply is already complete; this bounds how long we
 * wait for a trailing usage frame before returning, so an idle connection can
 * never leave the caller waiting for a response that has arrived.
 */
const DEFAULT_FINISH_GRACE_MS = 1_000;

export interface ChatStreamOptions {
  /** Override the no-data deadline (tests use a small value). */
  idleTimeoutMs?: number;
  /** Override the post-finish_reason wait for trailing usage. */
  finishGraceMs?: number;
}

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

/** Pull the provider's message out of an error payload of any shape. */
function providerMessage(payload: unknown): string | undefined {
  if (typeof payload === "string") return payload.trim().slice(0, 500) || undefined;
  if (!payload || typeof payload !== "object") return undefined;
  const body = payload as Record<string, unknown>;
  const nested = body.error;
  if (typeof nested === "string" && nested.trim()) return nested.trim();
  if (nested && typeof nested === "object") {
    const inner = (nested as Record<string, unknown>).message;
    if (typeof inner === "string" && inner.trim()) return inner.trim();
  }
  for (const key of ["message", "detail"]) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

/** An `event: error` frame may hold JSON or plain text; both keep the provider's cause. */
function errorFrameMessage(data: string): string | undefined {
  try {
    return providerMessage(JSON.parse(data));
  } catch {
    return data.trim().slice(0, 500) || undefined;
  }
}

type ReadOutcome =
  | { kind: "chunk"; chunk: ReadableStreamReadResult<Uint8Array> }
  | { kind: "timeout" }
  | { kind: "error"; error: unknown };

/** One read, bounded by `ms`, so a half-open connection cannot hang the caller. */
async function readWithDeadline(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  ms: number,
): Promise<ReadOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<ReadOutcome>((resolve) => {
    timer = setTimeout(() => resolve({ kind: "timeout" }), ms);
  });
  try {
    const read: Promise<ReadOutcome> = reader.read().then(
      (chunk): ReadOutcome => ({ kind: "chunk", chunk }),
      (error): ReadOutcome => ({ kind: "error", error }),
    );
    return await Promise.race([read, deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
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
  options: ChatStreamOptions = {},
): Promise<ChatUsage> {
  const idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  const finishGraceMs = options.finishGraceMs ?? DEFAULT_FINISH_GRACE_MS;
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

    /* An explicit error frame ends the stream. Checked before JSON parsing so a
       plain-text or `message`-only payload still surfaces the provider's cause. */
    if (eventName === "error") {
      throw new Error(errorFrameMessage(data) ?? "The stream failed.");
    }

    let event: any;
    try {
      event = JSON.parse(data);
    } catch {
      return false; /* a partial or non-JSON frame is not a completion signal */
    }

    /* Some providers report the failure inside a normal data frame. */
    if (event?.error) {
      throw new Error(providerMessage(event) ?? "The stream failed.");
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
    /* Fill only counts the provider has not already confirmed: a trailing usage
       chunk must never blank or override P2G's payg-usage numbers. */
    if (event?.usage) {
      if (typeof event.usage.prompt_tokens === "number" && usage.promptTokens === undefined) usage.promptTokens = event.usage.prompt_tokens;
      if (typeof event.usage.completion_tokens === "number" && usage.completionTokens === undefined) usage.completionTokens = event.usage.completion_tokens;
    }
    if (typeof choice?.finish_reason === "string" && choice.finish_reason) sawFinishReason = true;

    eventName = "";
    return false;
  };

  /* A user abort is rethrown untouched; anything else becomes an interruption. */
  const interrupted = (cause: unknown): unknown =>
    signal.aborted ? cause : new InterruptedStreamError(INTERRUPTED_STREAM_MESSAGE, { ...usage }, { cause });

  const abortReason = (): unknown =>
    signal.reason instanceof Error
      ? signal.reason
      : Object.assign(new Error("The request was aborted."), { name: "AbortError" });

  try {
    for (;;) {
      /* A finished reply only waits briefly for trailing usage; an unfinished one
         is abandoned once it stops sending data. Both keep the caller moving. */
      const outcome = await readWithDeadline(reader, sawFinishReason ? finishGraceMs : idleTimeoutMs);

      if (outcome.kind === "timeout") {
        if (signal.aborted) throw abortReason();
        if (sawDone || sawFinishReason) return usage;
        throw new InterruptedStreamError(STALLED_STREAM_MESSAGE, { ...usage });
      }
      if (outcome.kind === "error") {
        /* The reply already finished; a late transport failure cannot unsend it. */
        if (sawDone || sawFinishReason) return usage;
        throw interrupted(outcome.error);
      }
      if (outcome.chunk.done) break;
      const value = outcome.chunk.value;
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
