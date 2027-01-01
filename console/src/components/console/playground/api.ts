import type { StudioProps } from "./types";

export function bearer(session: any): Record<string, string> {
  return { Authorization: `Bearer ${session?.access_token}` };
}

export function jsonHeaders(session: any): Record<string, string> {
  return { "Content-Type": "application/json", ...bearer(session) };
}

/** Trim one candidate message and reject blanks, so a whitespace-only value cannot hide the fallback. */
function messageText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 500) : null;
}

/** "messages[0].content" from a validation error's `loc`, without the leading "body" or "query". */
function fieldName(loc: unknown): string {
  if (!Array.isArray(loc)) return "";
  const path = ["body", "query", "path", "header"].includes(String(loc[0])) ? loc.slice(1) : loc;
  return path
    .filter((part) => typeof part === "string" || typeof part === "number")
    .map((part, index) => (typeof part === "number" ? `[${part}]` : index ? `.${part}` : part))
    .join("");
}

/** Join the human messages of a list-shaped error body (FastAPI validation errors use `msg`). */
function listText(items: unknown[]): string | null {
  const parts = items
    .map((item) => {
      if (typeof item === "string") return messageText(item);
      if (item && typeof item === "object") {
        const record = item as { msg?: unknown; message?: unknown; detail?: unknown; loc?: unknown };
        const text = messageText(record.msg ?? record.message ?? record.detail);
        const field = fieldName(record.loc);
        return text && field ? `${field}: ${text}` : text;
      }
      return null;
    })
    .filter((part): part is string => !!part);
  return parts.length ? parts.join("; ").slice(0, 500) : null;
}

/** A boolean-ish check that also works on errors created in another realm. */
function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { name?: unknown }).name === "AbortError";
}

/** Pull a human message out of any error body the API returns. */
export function errorMessage(body: any, fallback: string): string {
  if (!body) return fallback;
  if (Array.isArray(body)) return listText(body) ?? fallback;
  const direct = messageText(body);
  if (direct) return direct;
  if (typeof body === "string") return fallback;
  const e = body.detail ?? body.error ?? body.message;
  if (Array.isArray(e)) return listText(e) ?? fallback;
  const fromField = messageText(e);
  if (fromField) return fromField;
  if (e && typeof e === "object") {
    const nested = messageText(e.message);
    if (nested) return nested;
    const json = JSON.stringify(e).slice(0, 500);
    /* A nested field that is present but blank is still no message: do not echo `{"message":""}`. */
    if (!json || /^\{\s*"?(?:message|detail|error)"?\s*:\s*"\s*"\s*\}$/.test(json)) return fallback;
    return json;
  }
  return fallback;
}

/** The result shape every caller already relies on: no extra response fields. */
export interface ApiJsonResult {
  data: any;
  headers: Headers;
}

/**
 * fetch + JSON with API error unwrapping. Throws Error(message).
 *
 * Cancellation belongs to the caller: an explicit `signal` wins, otherwise the one
 * already in `init` is forwarded unchanged. AbortError from the request or from the
 * body read is rethrown untouched so callers can tell cancellation from failure.
 *
 * The body is read once. A 204/205 is an explicit empty success and yields
 * `data: null`; any other successful response must carry valid JSON, so an empty or
 * malformed body throws instead of silently becoming `{}`.
 * Non-2xx responses use the JSON error detail when there is one, otherwise bounded
 * plain text, and always keep the HTTP status in the fallback, even when the body
 * cannot be read at all. Callers that poll jobs can therefore reject an empty body
 * instead of treating it as progress.
 */
export async function apiJson(p: Pick<StudioProps, "apiBase">, path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<ApiJsonResult> {
  const requestSignal = signal ?? init.signal ?? undefined;
  /* An omitted signal stays absent rather than becoming an own `signal: undefined` property. */
  const options: RequestInit = { ...init };
  if (requestSignal) options.signal = requestSignal;
  else delete options.signal;
  const r = await fetch(`${p.apiBase}${path}`, options);
  const headers = r.headers;

  let text: string;
  try {
    text = await r.text();
  } catch (error) {
    /* Cancellation is the caller's business; anything else keeps the status visible. */
    if (isAbortError(error)) throw error;
    throw new Error(r.ok
      ? `HTTP ${r.status}: the server returned an unreadable response.`
      : `HTTP ${r.status}`);
  }

  if (!r.ok) {
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* Plain text stays as-is; errorMessage bounds it. */
    }
    throw new Error(errorMessage(body, `HTTP ${r.status}`));
  }

  if (r.status === 204 || r.status === 205) return { data: null, headers };

  const trimmed = text.trim();
  if (!trimmed) throw new Error(`HTTP ${r.status}: the server returned an empty response.`);
  try {
    return { data: JSON.parse(trimmed), headers };
  } catch {
    throw new Error(`HTTP ${r.status}: the server returned a malformed JSON response.`);
  }
}

/**
 * The wording `assertOk` has always produced. It is kept apart from `errorMessage`
 * so the stricter apiJson formatting cannot change messages for callers this change
 * did not touch.
 */
function unchangedErrorMessage(body: any, fallback: string): string {
  if (!body) return fallback;
  if (typeof body === "string") return body.slice(0, 500) || fallback;
  const e = body.detail ?? body.error ?? body.message;
  if (typeof e === "string") return e;
  if (e && typeof e === "object") return e.message || JSON.stringify(e).slice(0, 500);
  return fallback;
}

/** Throws a clean Error for a non-ok Response, whatever the body type. */
export async function assertOk(r: Response): Promise<Response> {
  if (r.ok) return r;
  const text = await r.text().catch(() => "");
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* raw text */ }
  throw new Error(unchangedErrorMessage(body, `HTTP ${r.status}`));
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
