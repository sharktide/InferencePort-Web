import { assertOk, jsonHeaders } from "./api";
import type { StudioProps } from "./types";

export interface Usage {
  promptTokens?: number;
  completionTokens?: number;
}

export interface Delta {
  content?: string;
  reasoning?: string;
}

/** The stream ended before the server said the reply was complete. */
export class CutOffError extends Error {
  constructor() {
    super("The reply was cut off before it finished. Try again to get the whole reply.");
    this.name = "CutOffError";
  }
}

function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map((p: { text?: unknown }) => (typeof p?.text === "string" ? p.text : "")).join("");
  return "";
}

function usageOf(u: { prompt_tokens?: number; completion_tokens?: number } | undefined): Usage {
  return { promptTokens: u?.prompt_tokens, completionTokens: u?.completion_tokens };
}

/** POSTs a chat completion and reports deltas. Handles SSE and plain JSON responses. */
export async function requestCompletion(
  url: string,
  session: StudioProps["session"],
  payload: Record<string, unknown>,
  signal: AbortSignal,
  onDelta: (d: Delta) => void,
): Promise<Usage> {
  const r = await fetch(url, { method: "POST", headers: jsonHeaders(session), body: JSON.stringify(payload), signal });
  await assertOk(r);
  const usage: Usage = {};
  const ct = r.headers.get("content-type") ?? "";

  if (!ct.includes("text/event-stream")) {
    const d = await r.json().catch(() => ({}));
    const msg = d?.choices?.[0]?.message ?? {};
    const content = textOf(msg.content);
    const reasoning = msg.reasoning_content ?? msg.reasoning;
    if (content) onDelta({ content });
    if (typeof reasoning === "string" && reasoning) onDelta({ reasoning });
    return usageOf(d?.usage);
  }

  if (!r.body) throw new Error("The server returned an empty response.");
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  /* A connection that closes early ends the read loop the same way a finished reply does,
     so completion needs its own signal: [DONE] or a finish_reason. */
  let finished = false;

  /** Returns true when the stream signals completion. */
  const handle = (raw: string): boolean => {
    const line = raw.trim();
    if (!line.startsWith("data:")) return false;
    const data = line.slice(5).trim();
    if (!data) return false;
    if (data === "[DONE]") return (finished = true);
    let j: any;
    try {
      j = JSON.parse(data);
    } catch {
      return false;
    }
    if (j?.error) throw new Error(typeof j.error === "string" ? j.error : j.error?.message || "The stream failed.");
    if (j?.choices?.[0]?.finish_reason) finished = true;
    const delta = j?.choices?.[0]?.delta ?? {};
    const content = textOf(delta.content);
    if (content) onDelta({ content });
    const reasoning = delta.reasoning_content ?? delta.reasoning;
    if (typeof reasoning === "string" && reasoning) onDelta({ reasoning });
    if (j?.usage) Object.assign(usage, usageOf(j.usage));
    return false;
  };

  for (;;) {
    const { done, value } = await reader.read().catch((error: unknown) => {
      /* A user stop stays an abort. A dropped connection is a cut-off reply. */
      throw signal.aborted ? error : new CutOffError();
    });
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (handle(line)) {
        await reader.cancel().catch(() => undefined);
        return usage;
      }
    }
  }
  buffer += decoder.decode();
  for (const line of buffer.split("\n")) if (handle(line)) break;
  if (!finished) throw new CutOffError();
  return usage;
}
