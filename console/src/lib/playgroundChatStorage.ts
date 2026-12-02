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
   - Two tabs of the same account can write at any time. A save therefore never
     replaces the stored snapshot blindly: it reads the record, merges threads by id
     (newest `updatedAt` wins) and records deletions as tombstones, so a tab that has
     been idle cannot delete chats another tab just saved. A save with no new data
     writes nothing, which keeps the tabs from echoing each other forever.
   - The pre-account key `playground-chats-v1` recorded no owner. It is never read by
     loadThreads, never imported automatically and never shown: doing so would hand one
     person's chats to whoever signs in next. The UI offers an explicit, informed import
     (the person asserts the history is theirs; ownership cannot be verified) and an
     explicit delete, and leaves the data alone until one of those is chosen. Import is
     offered only while this browser has been used by a single account, an import claim
     keeps two tabs from taking the same ownerless copy, and threads that do not fit in
     the account snapshot stay in the ownerless copy instead of being dropped. Chats
     that were written while signed out can never be attributed with confidence.

   What namespacing is and is not
   Per-account keys stop one account from seeing another account's history in the UI.
   They are not a security boundary: anyone with access to this browser profile, this
   origin's developer tools, or a script running on the same origin can read every key.
   No UUID, storage key or token used here is encryption.

   Every storage access is guarded, so a denied, full or absent store degrades to
   in-memory chats rather than an exception. A failed *read* is reported separately
   from an empty history: the caller must not persist its initial state over a record
   it could not read. */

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

/** Distinguishes "nothing saved yet" from "the saved copy could not be read". */
export interface LoadResult {
  ok: boolean;
  threads: Thread[];
}

/** One account's stored record: the snapshot plus deletions not yet visible elsewhere. */
export interface StoredRecord {
  threads: Thread[];
  /** Thread id -> deletion timestamp. Older than the thread means the thread survived. */
  deleted: Record<string, number>;
}

/** Why an ownerless import was refused, when it was not a storage failure. */
export type ImportRefusal = "ownership" | "claim";

export interface ImportResult extends SaveResult {
  /** Legacy threads this account did not already have. */
  imported: number;
  /** Legacy threads that did not fit in the account snapshot and stay ownerless. */
  remaining: number;
  refused?: ImportRefusal;
}

/* ---------- Constants ---------- */

export const MAX_THREADS = 30;
/** Written before history was split per account. Its owner is unknown by design. */
export const LEGACY_STORE_KEY = "playground-chats-v1";
/** Accounts this browser has signed in with, so an ownerless copy cannot be claimed by a newcomer. */
export const ACCOUNT_REGISTRY_KEY = "playground-chats-v2:accounts";
const CLAIM_KEY = "playground-chats-v1:claim";
const SCOPE_PREFIX = "playground-chats-v2:";
const RECORD_VERSION = 3;
/** A claim older than this is treated as abandoned, so a crashed tab cannot block imports forever. */
const CLAIM_TTL_MS = 60_000;
/** Deletions are remembered long enough for every tab to see them, then forgotten. */
const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_TOMBSTONES = 200;
const MAX_ACCOUNTS_REMEMBERED = 20;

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

/** Every valid thread in a payload, uncapped, so an import cannot lose threads to the display cap. */
function parseAllThreads(raw: string | null | undefined): Thread[] {
  if (!raw) return [];
  try {
    const list: unknown = (JSON.parse(raw) as { threads?: unknown } | null)?.threads;
    if (!Array.isArray(list)) return [];
    return list
      .map(toThread)
      .filter((t): t is Thread => t !== null && t.messages.length > 0)
      .sort(byRecent);
  } catch {
    return [];
  }
}

export function parseThreads(raw: string | null | undefined): Thread[] {
  return parseAllThreads(raw).slice(0, MAX_THREADS);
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

function toDeleted(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== "object") return out;
  for (const [id, at] of Object.entries(value as Record<string, unknown>)) {
    if (typeof at === "number" && Number.isFinite(at)) out[id] = at;
  }
  return out;
}

/** Reads a stored payload of any supported version. Unknown shapes degrade to empty. */
export function parseStoredRecord(raw: string | null | undefined): StoredRecord {
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    return { threads: [], deleted: {} };
  }
  if (!parsed || typeof parsed !== "object") return { threads: [], deleted: {} };
  return {
    threads: parseThreads(raw),
    deleted: toDeleted((parsed as { deleted?: unknown }).deleted),
  };
}

/**
 * Unions two snapshots. For an id present in both, the newer `updatedAt` wins, and a
 * deletion tombstone removes the thread only when it is at least as new as the thread.
 * Kept pure and uncapped so callers can decide when to apply MAX_THREADS.
 */
export function mergeThreadLists(
  local: Thread[],
  remote: Thread[],
  deleted: Record<string, number> = {},
): Thread[] {
  const byId = new Map<string, Thread>();
  for (const t of remote) byId.set(t.id, t);
  for (const t of local) {
    const prev = byId.get(t.id);
    if (!prev || t.updatedAt >= prev.updatedAt) byId.set(t.id, t);
  }
  for (const [id, at] of Object.entries(deleted)) {
    const t = byId.get(id);
    if (t && at >= t.updatedAt) byId.delete(id);
  }
  return [...byId.values()].sort(byRecent);
}

function pruneTombstones(deleted: Record<string, number>, alive: Set<string>, now: number): Record<string, number> {
  const kept = Object.entries(deleted)
    /* A thread that survived is not deleted, whatever an older tombstone said. */
    .filter(([id, at]) => !alive.has(id) && Number.isFinite(at) && now - at <= TOMBSTONE_TTL_MS)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TOMBSTONES);
  return Object.fromEntries(kept);
}

/* ---------- Account-scoped history ---------- */

/** Reports whether the stored copy was actually readable, so callers can avoid overwriting it blind. */
export function loadThreadsState(accountId: string | null | undefined, storage?: KeyValueStorage | null): LoadResult {
  if (!isValidAccountId(accountId)) return { ok: false, threads: [] };
  const store = resolveStorage(storage);
  if (!store) return { ok: false, threads: [] };
  try {
    return { ok: true, threads: parseThreads(store.getItem(scopeKey(accountId))) };
  } catch {
    return { ok: false, threads: [] };
  }
}

export function loadThreads(accountId: string | null | undefined, storage?: KeyValueStorage | null): Thread[] {
  return loadThreadsState(accountId, storage).threads;
}

/**
 * Writes this tab's snapshot after merging it with whatever is stored now. `removed`
 * lists thread ids this tab deliberately deleted, which become tombstones so another
 * tab's next save cannot bring them back. Returns `blocked` rather than writing when
 * the existing record cannot be read: replacing an unread snapshot could erase it.
 */
export function saveThreads(
  accountId: string | null | undefined,
  threads: Thread[],
  storage?: KeyValueStorage | null,
  removed: string[] = [],
): SaveResult {
  if (!isValidAccountId(accountId)) return { ok: false, failure: "blocked" };
  const store = resolveStorage(storage);
  if (!store) return { ok: false, failure: "blocked" };
  const key = scopeKey(accountId);

  let raw: string | null;
  try {
    raw = store.getItem(key);
  } catch (error) {
    return { ok: false, failure: failureOf(error) };
  }

  const current = parseStoredRecord(raw);
  const now = Date.now();
  const deleted: Record<string, number> = { ...current.deleted };
  for (const id of removed) {
    const existing = current.threads.find((t) => t.id === id);
    /* Land after any timestamp the thread already carries, including a skewed future one. */
    deleted[id] = Math.max(now, (existing?.updatedAt ?? 0) + 1);
  }

  const merged = mergeThreadLists(threads, current.threads, deleted);
  const snapshot = serializeThreads(merged);
  const alive = new Set(snapshot.map((t) => t.id));
  const record = {
    version: RECORD_VERSION,
    threads: snapshot,
    deleted: pruneTombstones(deleted, alive, now),
  };

  try {
    store.setItem(key, JSON.stringify(record));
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

/* ---------- Ownership and single-claim import ---------- */

function readRegistry(store: KeyValueStorage): string[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(ACCOUNT_REGISTRY_KEY) || "null");
    const accounts = (parsed as { accounts?: unknown } | null)?.accounts;
    if (!Array.isArray(accounts)) return [];
    return accounts.filter((value): value is string => typeof value === "string" && value.length > 0);
  } catch {
    return [];
  }
}

/**
 * Records that this browser has signed in with `accountId`. Two or more entries mean the
 * ownerless history cannot be attributed to the current account, so import is refused.
 */
export function rememberAccount(accountId: string | null | undefined, storage?: KeyValueStorage | null): void {
  if (!isValidAccountId(accountId)) return;
  const store = resolveStorage(storage);
  if (!store) return;
  const accounts = readRegistry(store);
  if (accounts.includes(accountId)) return;
  accounts.push(accountId);
  try {
    store.setItem(
      ACCOUNT_REGISTRY_KEY,
      JSON.stringify({ version: 1, accounts: accounts.slice(-MAX_ACCOUNTS_REMEMBERED) }),
    );
  } catch {
    /* A full or blocked store only costs the guard, never the history itself. */
  }
}

export interface ImportEligibility {
  eligible: boolean;
  reason?: "multiple-accounts" | "other-account";
}

/**
 * Ownerless data may only be claimed while this browser has been used by one account.
 * That is the strongest ownership signal available: the older key predates per-account
 * scoping, so a second account on the same browser makes attribution impossible.
 */
export function legacyImportEligible(
  accountId: string | null | undefined,
  storage?: KeyValueStorage | null,
): ImportEligibility {
  if (!isValidAccountId(accountId)) return { eligible: false, reason: "other-account" };
  const store = resolveStorage(storage);
  if (!store) return { eligible: false, reason: "other-account" };
  const accounts = readRegistry(store);
  if (accounts.length > 1) return { eligible: false, reason: "multiple-accounts" };
  if (accounts.length === 1 && accounts[0] !== accountId) return { eligible: false, reason: "other-account" };
  return { eligible: true };
}

interface ClaimRecord {
  accountId: string;
  at: number;
}

function readClaim(store: KeyValueStorage): ClaimRecord | null {
  try {
    const parsed: unknown = JSON.parse(store.getItem(CLAIM_KEY) || "null");
    const accountId = (parsed as { accountId?: unknown } | null)?.accountId;
    const at = (parsed as { at?: unknown } | null)?.at;
    return typeof accountId === "string" && typeof at === "number" ? { accountId, at } : null;
  } catch {
    return null;
  }
}

type ClaimOutcome =
  | { ok: true }
  | { ok: false; conflict: true }
  | { ok: false; failure: StorageFailure };

/**
 * Claims the ownerless copy for one account and re-checks the claim and the payload
 * before the caller writes anything. Two tabs importing at once therefore cannot both
 * win: the loser sees the winner's claim or a changed payload and stops. A storage
 * failure is kept distinct from a lost claim so the caller can report the real cause.
 */
function claimLegacyImport(accountId: string, store: KeyValueStorage, expectedRaw: string): ClaimOutcome {
  const now = Date.now();
  const existing = readClaim(store);
  if (existing && existing.accountId !== accountId && now - existing.at < CLAIM_TTL_MS) {
    return { ok: false, conflict: true };
  }
  try {
    store.setItem(CLAIM_KEY, JSON.stringify({ accountId, at: now }));
  } catch (error) {
    return { ok: false, failure: failureOf(error) };
  }
  const confirmed = readClaim(store);
  if (!confirmed || confirmed.accountId !== accountId) return { ok: false, conflict: true };
  let current: string | null;
  try {
    current = store.getItem(LEGACY_STORE_KEY);
  } catch (error) {
    return { ok: false, failure: failureOf(error) };
  }
  return current === expectedRaw ? { ok: true } : { ok: false, conflict: true };
}

function releaseClaim(accountId: string, store: KeyValueStorage): void {
  const current = readClaim(store);
  if (!current || current.accountId !== accountId) return;
  try {
    store.removeItem(CLAIM_KEY);
  } catch {
    /* The claim expires on its own; leaving it cannot expose any history. */
  }
}

/**
 * Copies the ownerless legacy history into one account after the person explicitly
 * confirms it is theirs. The account copy is written first and the legacy copy is only
 * removed once every thread has a home; threads that do not fit within MAX_THREADS stay
 * in the ownerless key so nothing is silently dropped, and a failed cleanup is reported
 * so the notice is not hidden while the old copy can still be imported.
 */
export function importLegacyThreads(
  accountId: string | null | undefined,
  storage?: KeyValueStorage | null,
): ImportResult {
  if (!isValidAccountId(accountId)) return { ok: false, imported: 0, remaining: 0, failure: "blocked" };
  const store = resolveStorage(storage);
  if (!store) return { ok: false, imported: 0, remaining: 0, failure: "blocked" };

  let raw: string | null;
  try {
    raw = store.getItem(LEGACY_STORE_KEY);
  } catch {
    return { ok: false, imported: 0, remaining: 0, failure: "blocked" };
  }
  if (raw === null) return { ok: true, imported: 0, remaining: 0 };

  const ownership = legacyImportEligible(accountId, store);
  if (!ownership.eligible) return { ok: false, imported: 0, remaining: 0, refused: "ownership" };
  const claim = claimLegacyImport(accountId, store, raw);
  if (!claim.ok) {
    if ("failure" in claim) return { ok: false, imported: 0, remaining: 0, failure: claim.failure };
    return { ok: false, imported: 0, remaining: 0, refused: "claim" };
  }

  const legacy = parseAllThreads(raw);
  const before = new Set(loadThreads(accountId, store).map((t) => t.id));
  const merged = mergeThreadLists(loadThreads(accountId, store), legacy);
  const saved = saveThreads(accountId, merged, store);
  if (!saved.ok) {
    releaseClaim(accountId, store);
    return { ok: false, imported: 0, remaining: legacy.length, failure: saved.failure };
  }

  const storedIds = new Set(loadThreads(accountId, store).map((t) => t.id));
  const imported = legacy.filter((t) => storedIds.has(t.id) && !before.has(t.id)).length;
  const leftover = legacy.filter((t) => !storedIds.has(t.id));

  try {
    if (leftover.length === 0) store.removeItem(LEGACY_STORE_KEY);
    else store.setItem(LEGACY_STORE_KEY, JSON.stringify({ version: 1, threads: leftover }));
  } catch (error) {
    releaseClaim(accountId, store);
    return { ok: false, imported, remaining: leftover.length, failure: failureOf(error) };
  }

  releaseClaim(accountId, store);
  return { ok: true, imported, remaining: leftover.length };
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
