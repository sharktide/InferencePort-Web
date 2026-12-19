/** Ledger history helpers: page the API ledger, merge the views, and keep a browser-saved backfill of older rows. */
import type { UsageLedgerRow } from "./usageAnalytics";

/** The credits ledger API accepts 1 to 500 rows per page; newer backends add a next_cursor field. */
export const LEDGER_PAGE_LIMIT = 500;
/** The backend allows 60 ledger reads per minute; keep a safety margin under it. */
export const LEDGER_READS_PER_MINUTE = 45;
/** Page budget for one recap load: enough for a full year on any account, pacing to the read limit. */
export const MAX_LEDGER_PAGES = 240;
/** Hard ceiling for one recap load across all pages. */
export const MAX_LEDGER_HISTORY_ROWS = LEDGER_PAGE_LIMIT * MAX_LEDGER_PAGES;
/** Keep a full year of history in this browser when it fits the size budget. */
export const MAX_SAVED_ROWS = 25_000;
/** Stay well below the 5 MB localStorage limit so the rest of the console keeps working. */
export const MAX_SAVED_CHARS = 1_800_000;
export const SAVED_LEDGER_PREFIX = "inferenceport.yearInReview.ledger.v1:";

export type LedgerCoverage = "complete" | "legacy" | "capped";

export interface LedgerPayload {
  entries?: UsageLedgerRow[];
  next_cursor?: string | null;
  detail?: unknown;
}

interface LedgerStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function entryKey(entry: UsageLedgerRow, occurrence: Map<string, number>): string {
  if (entry.id) return "id:" + entry.id;
  let fingerprint: string;
  try {
    fingerprint = JSON.stringify(entry);
  } catch {
    fingerprint = String(entry.created_at || "") + "|" + String(entry.delta_credits) + "|" + String(entry.source_ref || "");
  }
  const count = (occurrence.get(fingerprint) || 0) + 1;
  occurrence.set(fingerprint, count);
  return "fp:" + fingerprint + "#" + count;
}

/**
 * Merge ledger lists and drop duplicate rows. The first copy wins, so pass the
 * newest API rows before older saved rows. Rows without an id fall back to a
 * fingerprint plus occurrence number, which keeps identical rows from one list.
 */
export function mergeLedgerEntries(...lists: UsageLedgerRow[][]): UsageLedgerRow[] {
  const merged: UsageLedgerRow[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    const occurrence = new Map<string, number>();
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const key = entryKey(entry, occurrence);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(entry);
    }
  }
  return merged;
}

/** Newest-first copy capped by row count and serialized size, so saved history cannot exhaust browser storage. */
export function pruneSavedLedger(
  entries: UsageLedgerRow[],
  maxRows: number = MAX_SAVED_ROWS,
  maxChars: number = MAX_SAVED_CHARS,
): UsageLedgerRow[] {
  const ordered = entries
    .map((entry, index) => ({ entry, index, ms: Date.parse(entry.created_at || "") }))
    .sort((a, b) => {
      const aTime = Number.isFinite(a.ms) ? a.ms : -Infinity;
      const bTime = Number.isFinite(b.ms) ? b.ms : -Infinity;
      return bTime - aTime || a.index - b.index;
    });
  const kept: UsageLedgerRow[] = [];
  let used = 2;
  for (const item of ordered) {
    if (kept.length >= maxRows) break;
    let size = 0;
    try {
      size = JSON.stringify(item.entry).length + 1;
    } catch {
      continue;
    }
    if (kept.length > 0 && used + size > maxChars) break;
    used += size;
    kept.push(item.entry);
  }
  return kept;
}

/** localStorage key for one user's saved recap history. */
export function savedLedgerStorageKey(userId: string): string {
  return SAVED_LEDGER_PREFIX + encodeURIComponent(userId);
}

/** Parse a saved history JSON string, returning an empty list for missing or malformed data. */
export function parseSavedLedger(raw: string | null): UsageLedgerRow[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((entry) => entry && typeof entry === "object") : [];
  } catch {
    return [];
  }
}

export function readSavedLedger(storage: LedgerStorage | null | undefined, userId: string): UsageLedgerRow[] {
  if (!storage || !userId) return [];
  try {
    return parseSavedLedger(storage.getItem(savedLedgerStorageKey(userId)));
  } catch {
    return [];
  }
}

export function writeSavedLedger(
  storage: LedgerStorage | null | undefined,
  userId: string,
  entries: UsageLedgerRow[],
): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(savedLedgerStorageKey(userId), JSON.stringify(pruneSavedLedger(entries)));
  } catch {
    /* storage can be full or disabled; the recap still works */
  }
}

/** Number of rows that came from saved browser history instead of the current API response. */
export function extraLedgerRows(merged: UsageLedgerRow[], fresh: UsageLedgerRow[]): number {
  return Math.max(0, merged.length - fresh.length);
}

export interface LedgerFetchOptions {
  /** Stop once a page's oldest row predates this time; the ledger is read newest-first. */
  sinceMs?: number;
  /** Called after every page with the number of rows loaded so far and the page's entries. */
  onProgress?: (rows: number, latest: UsageLedgerRow[]) => void;
  /** Injectable clock and sleep for tests. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function retryAfterMs(response: unknown): number {
  const headers = (response as { headers?: { get?: (name: string) => string | null } } | null)?.headers;
  try {
    const raw = headers?.get?.("retry-after");
    const seconds = raw == null ? NaN : Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(60_000, seconds * 1000);
  } catch {
    /* headers unavailable on this response */
  }
  return 60_000;
}

/** True when a page proves the ledger has moved before sinceMs: rows must arrive newest-first. */
function pagePassedCutoff(entries: UsageLedgerRow[], sinceMs: number): boolean {
  let oldest = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    const ms = Date.parse(entry.created_at || "");
    if (!Number.isFinite(ms)) return false;
    if (ms > oldest) return false;
    oldest = ms;
  }
  return Number.isFinite(oldest) && oldest < sinceMs;
}

/**
 * Read the full personal ledger. Newer backends return next_cursor and are paged until the whole
 * year is loaded (or the read budget is spent, pacing under the backend's reads-per-minute limit);
 * older backends cap each view at 500 rows, so we also pull the model-only view to recover model calls.
 */
export async function fetchLedgerHistory(
  apiBase: string,
  token: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  maxPages: number = MAX_LEDGER_PAGES,
  options: LedgerFetchOptions = {},
): Promise<{ rows: UsageLedgerRow[]; coverage: LedgerCoverage }> {
  const { sinceMs, onProgress } = options;
  const now = options.now || (() => Date.now());
  const sleep = options.sleep || defaultSleep;
  const rows: UsageLedgerRow[] = [];
  const seenCursors = new Set<string>();
  const readTimes: number[] = [];
  let cursor: string | null = null;
  let pages = 0;
  let paginated = false;
  let legacyCapped = false;
  let capped = false;
  const pageLimit = Math.max(1, maxPages);
  const requestSignal = () => AbortSignal.any([signal, AbortSignal.timeout(20_000)]);

  /* Sliding-window limiter: never more than LEDGER_READS_PER_MINUTE ledger reads per minute. */
  const waitTurn = async (): Promise<void> => {
    for (;;) {
      const minute = now();
      while (readTimes.length > 0 && minute - readTimes[0] >= 60_000) readTimes.shift();
      if (readTimes.length < LEDGER_READS_PER_MINUTE) return;
      await sleep(60_000 - (now() - readTimes[0]) + 250);
    }
  };

  const request = async (url: string): Promise<Response> => {
    let attempt = 0;
    for (;;) {
      await waitTurn();
      readTimes.push(now());
      const response = await fetchImpl(url, {
        headers: { Authorization: "Bearer " + token },
        signal: requestSignal(),
      });
      if (response.status !== 429 || attempt >= 2) return response;
      attempt++;
      await sleep(retryAfterMs(response));
    }
  };

  while (pages < pageLimit) {
    const url = apiBase + "/v1/credits/ledger?limit=" + LEDGER_PAGE_LIMIT + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");
    const response = await request(url);
    const payload = await response.json().catch(() => ({})) as LedgerPayload;
    if (!response.ok) {
      throw new Error(typeof payload.detail === "string" ? payload.detail : "Unable to load your usage (HTTP " + response.status + ").");
    }
    if (!Array.isArray(payload.entries)) throw new Error("The usage response was not in the expected format.");
    rows.push(...payload.entries);
    pages++;
    onProgress?.(rows.length, payload.entries);
    const hasCursorField = Object.prototype.hasOwnProperty.call(payload, "next_cursor");
    if (pages === 1) paginated = hasCursorField;
    if (paginated && sinceMs !== undefined && pagePassedCutoff(payload.entries, sinceMs)) break;
    if (!hasCursorField) {
      legacyCapped = payload.entries.length >= LEDGER_PAGE_LIMIT;
      break;
    }
    const next = typeof payload.next_cursor === "string" && payload.next_cursor ? payload.next_cursor : null;
    if (!next) break;
    if (next === cursor || seenCursors.has(next)) {
      capped = true;
      break;
    }
    seenCursors.add(next);
    cursor = next;
    if (pages >= pageLimit) {
      capped = true;
      break;
    }
  }
  if (!paginated && legacyCapped) {
    try {
      const response = await fetchImpl(apiBase + "/v1/credits/ledger/models?limit=" + LEDGER_PAGE_LIMIT, {
        headers: { Authorization: "Bearer " + token },
        signal: requestSignal(),
      });
      const payload = await response.json().catch(() => ({})) as LedgerPayload;
      if (response.ok && Array.isArray(payload.entries)) rows.push(...payload.entries);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
    }
  }
  const coverage: LedgerCoverage = capped ? "capped" : legacyCapped ? "legacy" : "complete";
  return { rows: mergeLedgerEntries(rows), coverage };
}
