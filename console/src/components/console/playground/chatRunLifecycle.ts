/**
 * Lifecycle rules for one streamed chat reply, kept free of React so the caller
 * behaviour (busy state, partial-text retention, retry targets and what happens
 * to the message a retry replaces) can be tested directly.
 */

/** Structural copy of the chat transcript's Stats, to avoid importing the view. */
export interface StreamStats {
  promptTokens?: number;
  completionTokens: number;
  estimated: boolean;
  ms: number;
  tps?: number;
}

export interface ConfirmedUsage {
  promptTokens?: number;
  completionTokens?: number;
}

/** Only counts the provider confirmed; an interruption must never invent numbers. */
export function interruptedStats(usage: ConfirmedUsage, ms: number): StreamStats | undefined {
  const completionTokens = usage.completionTokens;
  if (typeof completionTokens !== "number") return undefined;
  return {
    promptTokens: usage.promptTokens,
    completionTokens,
    estimated: false,
    ms,
    tps: ms > 0 && completionTokens > 0 ? completionTokens / (ms / 1000) : undefined,
  };
}

/** A reply worth keeping: text, reasoning, or confirmed usage to report. */
export function hasRetainableReply(reply: { text: string; reasoning: string; stats?: StreamStats }): boolean {
  return Boolean(reply.text || reply.reasoning || reply.stats);
}

export type StreamEnd = "completed" | "interrupted" | "aborted" | "failed";

export interface StreamEndInput {
  /** The streamed reply produced text or reasoning. */
  hasContent: boolean;
  /** The streamed reply produced confirmed usage (even with no text). */
  hasStats: boolean;
  /** The run replaced an existing message (a retry/regenerate). */
  supersedes: boolean;
}

export interface StreamEndDecision {
  /** Keep the newly streamed message. */
  keepNew: boolean;
  /** Keep the older message the run was replacing. */
  keepSuperseded: boolean;
  /** Offer a retry on the kept new message. */
  interrupted: boolean;
}

/**
 * Decides what survives at the end of a run:
 * - a completed reply replaces whatever it regenerated;
 * - an interrupted reply replaces the old one only when it holds something —
 *   otherwise the earlier partial reply is restored rather than deleted;
 * - a failed run never costs the user the reply that was already there.
 */
export function streamEndDecision(end: StreamEnd, input: StreamEndInput): StreamEndDecision {
  const complete = end === "completed";
  if (complete) return { keepNew: true, keepSuperseded: false, interrupted: false };
  if (end === "interrupted") {
    return input.hasContent || input.hasStats
      ? { keepNew: true, keepSuperseded: false, interrupted: true }
      : { keepNew: false, keepSuperseded: input.supersedes, interrupted: false };
  }
  if (end === "aborted") {
    return input.hasContent
      ? { keepNew: true, keepSuperseded: false, interrupted: false }
      : { keepNew: false, keepSuperseded: input.supersedes, interrupted: false };
  }
  return { keepNew: false, keepSuperseded: input.supersedes, interrupted: false };
}

/** Replace one thread in a list, leaving every other thread untouched. */
export function mapThread<T extends { id: string }>(threads: T[], id: string, fn: (t: T) => T): T[] {
  return threads.map((t) => (t.id === id ? fn(t) : t));
}

/** Replace one message inside one thread, leaving other messages and threads untouched. */
export function mapMsg<T extends { id: string; messages: M[] }, M extends { id: string }>(
  threads: T[],
  threadId: string,
  msgId: string,
  fn: (m: M) => M,
): T[] {
  return mapThread(threads, threadId, (t) => ({ ...t, messages: t.messages.map((m) => (m.id === msgId ? fn(m) : m)) }));
}

/**
 * Which error the chat shows: a run's error only in the thread it came from, so a
 * late failure cannot appear in the thread the user switched to. Errors without a
 * thread (form validation) always show.
 */
export function errorForThread(
  error: { message: string; threadId?: string } | null,
  activeThreadId: string | null,
): string | null {
  if (!error) return null;
  if (!error.threadId) return error.message;
  return error.threadId === activeThreadId ? error.message : null;
}

/** Only the run that still owns the abort controller may clear the busy flag. */
export function shouldClearBusy(owner: unknown, current: unknown): boolean {
  return owner === current;
}

export interface RetryCandidate {
  role: "user" | "assistant";
  interrupted?: boolean;
}

/**
 * The message the "Retry response" action applies to: only a trailing
 * interrupted assistant reply. A marker on an older turn (the conversation
 * continued past it) must not offer a retry.
 */
export function retryTargetIndex(messages: readonly RetryCandidate[]): number {
  if (messages.length === 0) return -1;
  const last = messages[messages.length - 1];
  return last.role === "assistant" && last.interrupted === true ? messages.length - 1 : -1;
}
