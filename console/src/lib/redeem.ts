/*
 * Redeem-code decoding and backend key lookup.
 *
 * A redeem code is Base58 text in the URL. It decodes to a raw
 * InferencePort API key ("ipa_live_…"). The key is then checked against
 * GET /v1/me; the backend validates it and returns its real metadata.
 */

export const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export const MAX_REDEEM_CODE_LENGTH = 2048;
export const REDEEM_QUERY_KEYS = ["key", "code", "c", "k", "redeem"] as const;
export const DEFAULT_API_BASE = "https://api.inferenceport.ai";
export const STAGING_API_BASE = "https://staging-api.inferenceport.ai";
export const KEY_INFO_PATH = "/v1/me";

const RAW_KEY_RE = /^ipa_(?:live|test)_[A-Za-z0-9_-]{8,256}$/;
const MAX_NAME_LENGTH = 80;
const MAX_BUDGET = 1e15;
const DAY_MS = 86_400_000;

export type RedeemErrorCode =
  | "missing"
  | "too-long"
  | "invalid-characters"
  | "invalid-text"
  | "invalid-key";

export class RedeemError extends Error {
  code: RedeemErrorCode;

  constructor(code: RedeemErrorCode, message: string) {
    super(message);
    this.name = "RedeemError";
    this.code = code;
    Object.setPrototypeOf(this, RedeemError.prototype);
  }
}

export type KeyCheckErrorCode =
  | "invalid"
  | "budget"
  | "forbidden"
  | "rate-limit"
  | "server"
  | "network"
  | "aborted";

export class KeyCheckError extends Error {
  code: KeyCheckErrorCode;
  status: number | null;

  constructor(code: KeyCheckErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "KeyCheckError";
    this.code = code;
    this.status = status;
    Object.setPrototypeOf(this, KeyCheckError.prototype);
  }
}

export interface ParamSource {
  get(name: string): string | null;
}

/** True when the URL asks the console to use the staging API (`?staging=true`). */
export function isStaging(search: string | ParamSource): boolean {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  return params.get("staging") === "true";
}

/** Picks the API base for the redeem page. `?staging=true` uses the staging API, like the console. */
export function resolveRedeemApiBase(search: string | ParamSource = "", configuredBase = DEFAULT_API_BASE): string {
  if (isStaging(search)) return STAGING_API_BASE;
  const base = String(configuredBase || "").trim().replace(/\/+$/, "");
  return base || DEFAULT_API_BASE;
}

export interface DecodedKey {
  /** Original Base58 text, trimmed. */
  code: string;
  /** Decoded InferencePort API key. */
  apiKey: string;
  encodedLength: number;
  decodedBytes: number;
}

export interface ParsedCodeParam {
  code: string;
  param: string;
}

export interface ParsedExpiry {
  iso: string;
  dateOnly: boolean;
}

export type ExpiryState = "none" | "active" | "soon" | "expired";

export interface ExpiryStatus {
  state: ExpiryState;
  remainingMs: number | null;
}

export interface KeyBudget {
  amount: number | null;
  label: "Monthly limit";
  unit: string;
}

export interface KeyOrganization {
  name: string;
  slug: string | null;
  role: string | null;
}

export interface KeyInfo {
  name: string | null;
  email: string | null;
  keyPrefix: string | null;
  budget: KeyBudget;
  monthlyLimit: number | null;
  allowedModels: string[] | null;
  hasKeyMetadata: boolean;
  organization: KeyOrganization | null;
  expiresAt: string | null;
  expiryDateOnly: boolean;
}

export interface FetchKeyInfoOptions {
  signal?: AbortSignal;
  apiBase?: string;
  fetchImpl?: typeof fetch;
}

/** Returns a user-facing problem with the code's shape, or null when it can be decoded. */
export function validateRedeemCode(value: string): string | null {
  const code = value.trim();
  if (!code) return "Paste a redeem code to continue.";
  if (code.length > MAX_REDEEM_CODE_LENGTH) {
    return `This redeem code is too long. It can have at most ${MAX_REDEEM_CODE_LENGTH.toLocaleString("en-US")} characters.`;
  }
  for (let i = 0; i < code.length; i += 1) {
    if (BASE58_ALPHABET.indexOf(code[i]) === -1) {
      return "This is not a valid Base58 code. Base58 never uses 0, O, I, or l.";
    }
  }
  return null;
}

/** Reads the first non-empty code query parameter. */
export function extractRedeemCode(params: ParamSource): ParsedCodeParam | null {
  for (const param of REDEEM_QUERY_KEYS) {
    const raw = params.get(param);
    if (raw && raw.trim()) return { code: raw.trim(), param };
  }
  return null;
}

/** Decodes Base58 (Bitcoin alphabet) into bytes, keeping leading zero bytes. */
export function decodeBase58(value: string): Uint8Array {
  const code = value.trim();
  const problem = validateRedeemCode(code);
  if (problem) {
    throw new RedeemError(!code ? "missing" : code.length > MAX_REDEEM_CODE_LENGTH ? "too-long" : "invalid-characters", problem);
  }

  let zeros = 0;
  while (zeros < code.length && code[zeros] === "1") zeros += 1;

  const base = BigInt(58);
  let number = BigInt(0);
  for (let i = zeros; i < code.length; i += 1) {
    number = number * base + BigInt(BASE58_ALPHABET.indexOf(code[i]));
  }

  let hex = number === BigInt(0) ? "" : number.toString(16);
  if (hex.length % 2 === 1) hex = "0" + hex;
  const bodyLength = hex.length / 2;
  const bytes = new Uint8Array(zeros + bodyLength);
  for (let i = 0; i < bodyLength; i += 1) {
    bytes[zeros + i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function decodeBase58Text(value: string): { text: string; bytes: Uint8Array } {
  const bytes = decodeBase58(value);
  if (bytes.length === 0) {
    throw new RedeemError("invalid-text", "This redeem code is empty.");
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new RedeemError("invalid-text", "This code decoded to bytes that are not valid text.");
  }
  return { text: text.replace(/^\uFEFF/, "").trim(), bytes };
}

/** Decodes a Base58 redeem code into a raw InferencePort API key. */
export function decodeRedeemCode(code: string): DecodedKey {
  const trimmed = code.trim();
  const { text, bytes } = decodeBase58Text(trimmed);
  if (!text) {
    throw new RedeemError("invalid-text", "This redeem code is empty.");
  }
  if (!RAW_KEY_RE.test(text)) {
    throw new RedeemError(
      "invalid-key",
      "This code does not contain an InferencePort API key. Expected a key that starts with ipa_live_.",
    );
  }
  return {
    code: trimmed,
    apiKey: text,
    encodedLength: trimmed.length,
    decodedBytes: bytes.length,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return Array.from(clean).slice(0, MAX_NAME_LENGTH).join("");
}

function finiteAmount(value: unknown): number | null {
  const amount = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(amount) && amount >= 0 && amount <= MAX_BUDGET ? amount : null;
}

function textValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean || null;
}

function stringList(value: unknown, maxItems = 100, maxLength = 160): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const clean = item.trim();
    if (!clean || clean.length > maxLength) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out.length ? out : null;
}

function parseOrganization(value: unknown): KeyOrganization | null {
  if (!isRecord(value)) return null;
  const name = normalizeName(value.name);
  if (!name) return null;
  return {
    name,
    slug: textValue(value.slug),
    role: textValue(value.role)?.toLowerCase() ?? null,
  };
}

/** Parses ISO dates, date-only strings and epoch timestamps (seconds or milliseconds). */
export function parseExpiry(value: unknown): ParsedExpiry | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    const ms = value < 1e12 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : { iso: date.toISOString(), dateOnly: false };
  }
  if (typeof value !== "string") return null;

  const text = value.trim();
  if (!text) return null;

  if (/^\d{9,16}$/.test(text)) {
    const numeric = Number(text);
    const ms = numeric < 1e12 ? numeric * 1000 : numeric;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : { iso: date.toISOString(), dateOnly: false };
  }

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return { iso: date.toISOString(), dateOnly: true };
  }

  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) return null;
  return { iso: new Date(parsed).toISOString(), dateOnly: false };
}

/** Turns a GET /v1/me response into the fields the redeem page shows. */
export function parseKeyInfo(payload: unknown): KeyInfo {
  if (!isRecord(payload)) {
    throw new KeyCheckError("server", "The server returned an unexpected response.");
  }
  const identity = isRecord(payload.identity) ? payload.identity : null;
  const wallet = isRecord(payload.wallet) ? payload.wallet : null;
  const key = isRecord(payload.key) ? payload.key : null;
  if (!identity && !wallet && !key) {
    throw new KeyCheckError("server", "The server returned an unexpected response.");
  }

  const monthlyLimit = finiteAmount(key?.monthlyCreditLimit ?? key?.monthly_credit_limit);
  const expiry = parseExpiry(key?.expiresAt ?? key?.expires_at);

  // The budget card shows the key's own monthly limit. Never fall back to the
  // account or organization wallet balance: a key without a limit is unlimited.
  const budget: KeyBudget = monthlyLimit !== null
    ? { amount: monthlyLimit, label: "Monthly limit", unit: "credits / month" }
    : { amount: null, label: "Monthly limit", unit: "No limit set" };

  return {
    name: normalizeName(key?.name),
    email: textValue(identity?.email),
    keyPrefix: textValue(key?.keyPrefix ?? key?.key_prefix),
    budget,
    monthlyLimit,
    allowedModels: stringList(key?.allowedModels ?? key?.allowed_models),
    hasKeyMetadata: key !== null,
    organization: parseOrganization(key?.organization),
    expiresAt: expiry?.iso ?? null,
    expiryDateOnly: expiry?.dateOnly ?? false,
  };
}

function safeDetail(data: unknown): string | null {
  if (!isRecord(data)) return null;
  const detail = typeof data.detail === "string" ? data.detail : typeof data.error === "string" ? data.error : null;
  if (!detail) return null;
  const clean = detail.replace(/\s+/g, " ").trim();
  return clean && clean.length <= 180 ? clean : null;
}

function errorName(error: unknown): string | null {
  return isRecord(error) && typeof error.name === "string" ? error.name : null;
}

/** Checks a raw API key with GET /v1/me and loads its metadata from the backend. */
export async function fetchKeyInfo(apiKey: string, options: FetchKeyInfoOptions = {}): Promise<KeyInfo> {
  const apiBase = (options.apiBase ?? DEFAULT_API_BASE).replace(/\/+$/, "");
  const fetcher = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetcher(`${apiBase}${KEY_INFO_PATH}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
      cache: "no-store",
      signal: options.signal,
    });
  } catch (error) {
    if (errorName(error) === "AbortError") {
      throw new KeyCheckError("aborted", "The check was cancelled.");
    }
    throw new KeyCheckError("network", "Could not reach InferencePort. Check your connection and try again.");
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail = safeDetail(data);
    if (response.status === 401) {
      throw new KeyCheckError("invalid", "This key is invalid, revoked, or expired.", 401);
    }
    if (response.status === 402) {
      throw new KeyCheckError("budget", detail || "This key has reached its monthly budget.", 402);
    }
    if (response.status === 403) {
      throw new KeyCheckError("forbidden", detail || "This key cannot be used.", 403);
    }
    if (response.status === 429) {
      throw new KeyCheckError("rate-limit", "Too many checks. Try again in a minute.", 429);
    }
    throw new KeyCheckError("server", detail || "The server could not verify this key. Try again.", response.status);
  }

  return parseKeyInfo(data);
}

export function formatBudget(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatExpiryDate(iso: string, dateOnly = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const base = `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()} UTC`;
  if (dateOnly) return base;
  const hours24 = date.getUTCHours();
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours = hours24 % 12 || 12;
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${base} · ${hours}:${minutes} ${suffix}`;
}

export function expiryStatus(expiresAt: string | null, now: number): ExpiryStatus {
  if (!expiresAt) return { state: "none", remainingMs: null };
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return { state: "none", remainingMs: null };
  const remainingMs = end - now;
  if (remainingMs <= 0) return { state: "expired", remainingMs };
  if (remainingMs <= 7 * DAY_MS) return { state: "soon", remainingMs };
  return { state: "active", remainingMs };
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  const clock = `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  return days > 0 ? `${days}d ${clock}` : clock;
}

/** The console subdomain omits /console in public URLs; the main domain keeps it. */
export function consolePath(hostname: string, suffix = ""): string {
  const prefix = hostname === "console.inferenceport.ai" ? "" : "/console";
  const clean = suffix.replace(/^\/+/, "");
  return clean ? `${prefix}/${clean}` : `${prefix}/`;
}

export function redeemHref(hostname: string, code?: string | null, search: string | ParamSource = ""): string {
  const base = consolePath(hostname, "redeem/");
  const params = new URLSearchParams();
  if (code) params.set("key", code);
  if (isStaging(search)) params.set("staging", "true");
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
