/*
 * Redeem-code decoding and display helpers.
 *
 * A redeem code is Base58 text in the URL. It decodes to either:
 *   1. A raw InferencePort API key ("ipa_live_…"), or
 *   2. A UTF-8 JSON object: {"key":"ipa_live_…","name":"…","budget":2500,"expires":"2027-01-01T00:00:00Z"}
 *
 * For raw-key codes, name/budget/expiry can ride along as query parameters
 * (name, budget, expires). This module never calls the network.
 */

export const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export const MAX_REDEEM_CODE_LENGTH = 2048;
export const REDEEM_QUERY_KEYS = ["key", "code", "c", "k", "redeem"] as const;

const RAW_KEY_RE = /^ipa_(?:live|test)_[A-Za-z0-9_-]{8,256}$/;
const MAX_NAME_LENGTH = 80;
const MAX_BUDGET = 1e15;
const DAY_MS = 86_400_000;

const KEY_FIELDS = ["key", "apiKey", "api_key", "rawKey", "raw_key", "token", "secret", "value"];
const NAME_FIELDS = ["name", "label", "title", "keyName", "key_name"];
const BUDGET_FIELDS = [
  "budget",
  "monthly_credit_limit",
  "monthlyCreditLimit",
  "limit",
  "credit_limit",
  "creditLimit",
  "monthly_limit",
  "monthlyLimit",
  "credits",
  "cap",
];
const EXPIRY_FIELDS = ["expiresAt", "expires_at", "expires", "expiry", "expiration", "exp", "valid_until"];

const NAME_PARAM_KEYS = ["name", "label", "title", "keyName", "key_name"];
const BUDGET_PARAM_KEYS = [
  "budget",
  "limit",
  "credits",
  "cap",
  "credit_limit",
  "creditLimit",
  "monthly_credit_limit",
  "monthlyCreditLimit",
  "monthly_limit",
  "monthlyLimit",
];
const EXPIRY_PARAM_KEYS = ["expires", "expiry", "expiresAt", "expires_at", "expiration", "exp", "valid_until"];

export type RedeemErrorCode =
  | "missing"
  | "too-long"
  | "invalid-characters"
  | "invalid-text"
  | "invalid-payload"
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

export interface ParamSource {
  get(name: string): string | null;
}

export interface RedeemCode {
  /** Original Base58 text, trimmed. */
  code: string;
  /** Decoded InferencePort API key. */
  apiKey: string;
  name: string | null;
  /** Monthly key budget in credits, or null when the code sets no limit. */
  budget: number | null;
  /** ISO timestamp, or null when the code sets no expiry. */
  expiresAt: string | null;
  expiryDateOnly: boolean;
  format: "raw-key" | "json";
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

export type CodeDensity = "xl" | "compact" | "dense";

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
    throw new RedeemError("invalid-text", "This code decoded to bytes that are not valid UTF-8 text.");
  }
  return { text: text.replace(/^\uFEFF/, "").trim(), bytes };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstValue(source: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const value = source[key];
    if (value === null || value === undefined) continue;
    if (typeof value === "string" && !value.trim()) continue;
    return value;
  }
  return undefined;
}

function readParam(params: ParamSource | null | undefined, keys: readonly string[]): string | null {
  if (!params) return null;
  for (const key of keys) {
    const value = params.get(key);
    if (value !== null && value.trim() !== "") return value;
  }
  return null;
}

export function normalizeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return Array.from(clean).slice(0, MAX_NAME_LENGTH).join("");
}

/** Parses a credit amount such as 2500, "2,500", "$2,500" or "1.5m". */
export function parseBudget(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 && value <= MAX_BUDGET ? value : null;
  }
  if (typeof value !== "string") return null;

  let text = value.trim().toLowerCase().replace(/[,_\s]/g, "");
  if (!text) return null;
  text = text.replace(/^\$/, "").replace(/(credits?|usd)$/, "");
  let multiplier = 1;
  const suffix = /([kmb])$/.exec(text);
  if (suffix) {
    multiplier = suffix[1] === "k" ? 1e3 : suffix[1] === "m" ? 1e6 : 1e9;
    text = text.slice(0, -1);
  }
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const amount = Number(text) * multiplier;
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_BUDGET) return null;
  return Number(amount.toPrecision(12));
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

/**
 * Decodes a redeem code into the API key and its display metadata.
 * Query parameters override matching metadata embedded in a JSON payload.
 */
export function decodeRedeemCode(code: string, params?: ParamSource | null): RedeemCode {
  const trimmed = code.trim();
  const { text, bytes } = decodeBase58Text(trimmed);
  if (!text) {
    throw new RedeemError("invalid-payload", "This redeem code is empty.");
  }

  let format: RedeemCode["format"] = "raw-key";
  let candidate = text;
  let name: string | null = null;
  let budget: number | null = null;
  let expiry: ParsedExpiry | null = null;

  if (text.startsWith("{")) {
    format = "json";
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new RedeemError("invalid-payload", "This redeem code's contents are not valid JSON.");
    }
    if (!isRecord(payload)) {
      throw new RedeemError("invalid-payload", "This redeem code's payload must be a JSON object.");
    }
    const keyValue = firstValue(payload, KEY_FIELDS);
    if (typeof keyValue !== "string") {
      throw new RedeemError("invalid-payload", "This redeem code's payload does not contain an API key.");
    }
    candidate = keyValue.trim();
    name = normalizeName(firstValue(payload, NAME_FIELDS));
    budget = parseBudget(firstValue(payload, BUDGET_FIELDS));
    expiry = parseExpiry(firstValue(payload, EXPIRY_FIELDS));
  }

  const apiKey = candidate.trim();
  if (!RAW_KEY_RE.test(apiKey)) {
    throw new RedeemError(
      "invalid-key",
      "This code decoded, but it does not contain an InferencePort API key. Expected a key that starts with ipa_live_.",
    );
  }

  const queryName = normalizeName(readParam(params, NAME_PARAM_KEYS));
  const queryBudget = parseBudget(readParam(params, BUDGET_PARAM_KEYS));
  const queryExpiry = parseExpiry(readParam(params, EXPIRY_PARAM_KEYS));
  if (queryName !== null) name = queryName;
  if (queryBudget !== null) budget = queryBudget;
  if (queryExpiry !== null) expiry = queryExpiry;

  return {
    code: trimmed,
    apiKey,
    name,
    budget,
    expiresAt: expiry?.iso ?? null,
    expiryDateOnly: expiry?.dateOnly ?? false,
    format,
    encodedLength: trimmed.length,
    decodedBytes: bytes.length,
  };
}

/** Splits a Base58 code into readable, non-wrapping chunks for the ticket. */
export function formatCodeChunks(code: string, size: number): string[] {
  const clean = code.replace(/\s+/g, "");
  if (clean.length === 0) return [];
  const step = Math.max(1, Math.floor(size) || 1);
  const chunks: string[] = [];
  for (let i = 0; i < clean.length; i += step) chunks.push(clean.slice(i, i + step));
  return chunks;
}

export function codeDensity(length: number): { density: CodeDensity; chunkSize: number } {
  if (length <= 72) return { density: "xl", chunkSize: 4 };
  if (length <= 140) return { density: "compact", chunkSize: 5 };
  return { density: "dense", chunkSize: 8 };
}

/** Stable 8-character fingerprint for the ticket serial. Not a security checksum. */
export function codeFingerprint(code: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < code.length; i += 1) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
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

export function redeemHref(hostname: string, code?: string | null): string {
  const base = consolePath(hostname, "redeem/");
  return code ? `${base}?key=${encodeURIComponent(code)}` : base;
}
