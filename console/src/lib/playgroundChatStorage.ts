/* Playground text-chat history, kept in this browser only.

   Layout
   - Every signed-in account writes to its own key: `playground-chats-v2:<user id>`.
     The scope is the Supabase user UUID and nothing else: never the email, the access
     token or the workspace slug. Emails change and tokens rotate, but the UUID is
     stable, so a token refresh keeps the same history.
   - localStorage gives this origin roughly 5 MB, shared by every account on the
     device. Only text is stored: image data URLs are dropped and replaced by their
     count, empty threads are discarded and the newest MAX_THREADS are kept, so even
     a full history stays well inside that budget. If the origin is full or storage is
     blocked, saveThreads reports the failure instead of throwing and the Playground
     tells the user the conversation will not survive a reload.
   - The pre-account key `playground-chats-v1` recorded no owner. It is never read by
     loadThreads, never imported automatically and never shown: doing so would hand one
     person's chats to whoever signs in next. The UI offers an explicit, informed import
     (the person asserts the history is theirs; ownership cannot be verified) and an
     explicit delete, and leaves the data alone until one of those is chosen. Chats that
     were written while signed out can never be attributed with confidence.

   What namespacing is and is not
   Per-account keys stop one account from seeing another account's history in the UI.
   They are not a security boundary: anyone with access to this browser profile, this
   origin's developer tools, or a script running on the same origin can read every key.
   No UUID, storage key or token used here is encryption.

   Every storage access is guarded, so a denied, full or absent store degrades to
   in-memory chats rather than an exception. */

/* ---------- Types ---------- */

export type Role = "user" | "assistant";

export interface Stats {
  promptTokens?: number;
  /** Real count from usage, or a rough estimate when the server sent none. */
  completionTokens: number;
  estimated: boolean;
  ms: number;
  tps?: number;
}

export interface ChatMsg {
  id: string;
  role: Role;
  content: string;
  /** Data URLs for vision input. Held in memory only, never persisted. */
  images?: string[];
  /** Number of images that were attached; kept so a reloaded message still explains itself. */
  imageCount?: number;
  reasoning?: string;
  stats?: Stats;
  status?: "streaming" | "done" | "stopped";
}

export interface Thread {
  id: string;
  title: string;
  updatedAt: number;
  model: string;
  system: string;
  messages: ChatMsg[];
}

/** The minimal localStorage surface used here, so tests can pass a fake store. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type StorageFailure = "blocked" | "quota";

export interface SaveResult {
  ok: boolean;
  failure?: StorageFailure;
}

export interface ImportResult extends SaveResult {
  imported: number;
}

/* ---------- Constants ---------- */

export const MAX_THREADS = 30;
/** Written before history was split per account. Its owner is unknown by design. */
export const LEGACY_STORE_KEY = "playground-chats-v1";
const SCOPE_PREFIX = "playground-chats-v2:";
const RECORD_VERSION = 2;

/* ---------- Scoping ---------- */

/** Accepts only a non-empty, bounded identifier; nothing else ever becomes a key. */
export function isValidAccountId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 128;
}

export function scopeKey(accountId: string): string {
  return `${SCOPE_PREFIX}${accountId}`;
}

function resolveStorage(provided?: KeyValueStorage | null): KeyValueStorage | null {
  if (provided) return provided;
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    /* Access to localStorage itself can throw when the origin is blocked. */
    return null;
  }
}

function failureOf(error: unknown): StorageFailure {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name?: unknown }).name)
      : "";
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || name === "QUOTA_EXCEEDED_ERR"
    ? "quota"
    : "blocked";
}

/* ---------- Validation ---------- */

const byRecent = (a: Thread, b: Thread) => b.updatedAt - a.updatedAt;

function toMsg(value: unknown): ChatMsg | null {
  if (!value || typeof value !== "object") return null;
  const m = value as Partial<ChatMsg>;
  if (typeof m.id !== "string" || typeof m.content !== "string") return null;
  if (m.role !== "user" && m.role !== "assistant") return null;
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    reasoning: typeof m.reasoning === "string" ? m.reasoning : undefined,
    imageCount: typeof m.imageCount === "number" ? m.imageCount : undefined,
    stats: m.stats,
    /* A message interrupted by a reload is no longer streaming. */
    status: m.status === "streaming" ? "stopped" : m.status,
  };
}

function toThread(value: unknown): Thread | null {
  if (!value || typeof value !== "object") return null;
  const t = value as Partial<Thread>;
  if (typeof t.id !== "string" || typeof t.title !== "string" || typeof t.updatedAt !== "number") return null;
  if (!Array.isArray(t.messages)) return null;
  return {
    id: t.id,
    title: t.title,
    updatedAt: t.updatedAt,
    model: typeof t.model === "string" ? t.model : "",
    system: typeof t.system === "string" ? t.system : "",
    messages: t.messages.map(toMsg).filter((m): m is ChatMsg => m !== null),
  };
}

export function parseThreads(raw: string | null | undefined): Thread[] {
  if (!raw) return [];
  try {
    const list: unknown = (JSON.parse(raw) as { threads?: unknown } | null)?.threads;
    if (!Array.isArray(list)) return [];
    return list
      .map(toThread)
      .filter((t): t is Thread => t !== null && t.messages.length > 0)
      .sort(byRecent)
      .slice(0, MAX_THREADS);
  } catch {
    return [];
  }
}

/** The exact shape written to storage: newest first, text only, no image data URLs. */
export function serializeThreads(threads: Thread[]): Thread[] {
  return [...threads]
    .sort(byRecent)
    .filter((t) => t.messages.length > 0)
    .slice(0, MAX_THREADS)
    .map((t) => ({
      ...t,
      messages: t.messages.map(({ images, ...m }) => ({
        ...m,
        imageCount: images?.length ?? m.imageCount,
        status: m.status === "streaming" ? ("stopped" as const) : m.status,
      })),
    }));
}

/* ---------- Account-scoped history ---------- */

export function loadThreads(accountId: string | null | undefined, storage?: KeyValueStorage | null): Thread[] {
  if (!isValidAccountId(accountId)) return [];
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    return parseThreads(store.getItem(scopeKey(accountId)));
  } catch {
    return [];
  }
}

export function saveThreads(
  accountId: string | null | undefined,
  threads: Thread[],
  storage?: KeyValueStorage | null,
): SaveResult {
  if (!isValidAccountId(accountId)) return { ok: false, failure: "blocked" };
  const store = resolveStorage(storage);
  if (!store) return { ok: false, failure: "blocked" };
  try {
    store.setItem(scopeKey(accountId), JSON.stringify({ version: RECORD_VERSION, threads: serializeThreads(threads) }));
    return { ok: true };
  } catch (error) {
    return { ok: false, failure: failureOf(error) };
  }
}

export function clearThreads(accountId: string | null | undefined, storage?: KeyValueStorage | null): SaveResult {
  if (!isValidAccountId(accountId)) return { ok: false, failure: "blocked" };
  const store = resolveStorage(storage);
  if (!store) return { ok: false, failure: "blocked" };
  try {
    store.removeItem(scopeKey(accountId));
    return { ok: true };
  } catch (error) {
    return { ok: false, failure: failureOf(error) };
  }
}

/* ---------- Ownerless legacy history ---------- */

export function hasLegacyHistory(storage?: KeyValueStorage | null): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(LEGACY_STORE_KEY) !== null;
  } catch {
    return false;
  }
}

export function readLegacyThreads(storage?: KeyValueStorage | null): Thread[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    return parseThreads(store.getItem(LEGACY_STORE_KEY));
  } catch {
    return [];
  }
}

/**
 * Copies the ownerless legacy history into one account after the person explicitly
 * confirms it is theirs. The legacy copy is removed only after the account copy has
 * been written; a failed write leaves the old data untouched.
 */
export function importLegacyThreads(
  accountId: string | null | undefined,
  storage?: KeyValueStorage | null,
): ImportResult {
  if (!isValidAccountId(accountId)) return { ok: false, imported: 0, failure: "blocked" };
  const store = resolveStorage(storage);
  if (!store) return { ok: false, imported: 0, failure: "blocked" };

  let raw: string | null;
  try {
    raw = store.getItem(LEGACY_STORE_KEY);
  } catch {
    return { ok: false, imported: 0, failure: "blocked" };
  }
  if (raw === null) return { ok: true, imported: 0 };

  const merged = loadThreads(accountId, store);
  const seen = new Set(merged.map((t) => t.id));
  let imported = 0;
  for (const thread of parseThreads(raw)) {
    if (seen.has(thread.id)) continue;
    seen.add(thread.id);
    merged.push(thread);
    imported += 1;
  }

  const saved = saveThreads(accountId, merged, store);
  if (!saved.ok) return { ok: false, imported: 0, failure: saved.failure };
  try {
    store.removeItem(LEGACY_STORE_KEY);
  } catch {
    /* The account copy exists; an unremovable legacy key is only extra local data. */
  }
  return { ok: true, imported };
}

export function deleteLegacyHistory(storage?: KeyValueStorage | null): SaveResult {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, failure: "blocked" };
  try {
    store.removeItem(LEGACY_STORE_KEY);
    return { ok: true };
  } catch (error) {
    return { ok: false, failure: failureOf(error) };
  }
}
