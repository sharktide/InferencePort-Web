const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function loadTs(file) {
  const source = fs.readFileSync(file, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const moduleScope = { exports: {} };
  vm.runInNewContext(compiled, {
    exports: moduleScope.exports,
    module: moduleScope,
    TextDecoder,
    URLSearchParams,
    encodeURIComponent,
    console,
  });
  return moduleScope.exports;
}

const redeem = loadTs(path.join(__dirname, "../src/lib/redeem.ts"));
const {
  BASE58_ALPHABET,
  DEFAULT_API_BASE,
  STAGING_API_BASE,
  MAX_REDEEM_CODE_LENGTH,
  KeyCheckError,
  RedeemError,
  validateRedeemCode,
  extractRedeemCode,
  decodeBase58,
  decodeBase58Text,
  decodeRedeemCode,
  normalizeName,
  parseExpiry,
  parseKeyInfo,
  fetchKeyInfo,
  isStaging,
  resolveRedeemApiBase,
  formatBudget,
  formatExpiryDate,
  expiryStatus,
  formatCountdown,
  consolePath,
  redeemHref,
} = redeem;

// Test-only Base58 encoder (Bitcoin alphabet, keeps leading zero bytes).
function encodeBase58(input) {
  const bytes = typeof input === "string" ? Buffer.from(input, "utf8") : Uint8Array.from(input);
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  let number = BigInt(0);
  for (const byte of bytes) number = number * BigInt(256) + BigInt(byte);
  let out = "";
  const base = BigInt(58);
  while (number > BigInt(0)) {
    out = BASE58_ALPHABET[Number(number % base)] + out;
    number /= base;
  }
  return "1".repeat(zeros) + out;
}

// Synthetic test key only. Never use a real key in fixtures.
const TEST_KEY = "ipa_live_7Hn3kP9qR2sT5vW8xY1zA4bC6dE8fG0hJ2kL4mN";
const RAW_CODE = encodeBase58(TEST_KEY);

const params = (query) => new URLSearchParams(query);
const plain = (value) => JSON.parse(JSON.stringify(value));
const expectRedeemError = (fn, code) => {
  assert.throws(fn, (error) => error instanceof RedeemError && error.code === code);
};
const expectCheckError = (fn, code, status = null) => {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof KeyCheckError, `expected KeyCheckError, got ${error}`);
    assert.equal(error.code, code);
    if (status !== null) assert.equal(error.status, status);
    return true;
  });
};

const okResponse = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
});
const errorResponse = (status, payload) => ({
  ok: false,
  status,
  json: async () => payload,
});

const FULL_ME = {
  identity: { email: "dev@example.com", auth_type: "api_key", user_id: "user-1" },
  key: {
    name: "  Launch   Key  ",
    keyPrefix: "ipa_live_7Hn3kP9",
    monthlyCreditLimit: 2500,
    expiresAt: "2027-06-30T12:30:00Z",
    allowedModels: ["  gpt-4o ", "claude-sonnet-*", "gpt-4o", 7, ""],
    allowedModalities: ["text"],
    rateLimitRpm: null,
    organization: { id: "org-1", name: "  Acme   Labs ", slug: "acme", role: "Owner" },
  },
  wallet: {
    balance_credits: 47.8969,
    paid_credits: 47.8969,
    monthly_spend_limit: null,
  },
  usage_summary: {},
};

test("validateRedeemCode accepts Base58 and rejects empty, oversized and ambiguous characters", () => {
  assert.equal(validateRedeemCode(RAW_CODE), null);
  assert.equal(validateRedeemCode(" \n\t "), "Paste a redeem code to continue.");
  assert.equal(validateRedeemCode(`  ${RAW_CODE}  `), null);
  assert.match(validateRedeemCode("abc0def"), /not a valid Base58/);
  for (const char of ["0", "O", "I", "l", " ", "+", "/"]) {
    assert.match(validateRedeemCode(`abc${char}def`), /not a valid Base58/, `rejects ${JSON.stringify(char)}`);
  }
  assert.equal(validateRedeemCode("1".repeat(MAX_REDEEM_CODE_LENGTH)), null);
  assert.match(validateRedeemCode("1".repeat(MAX_REDEEM_CODE_LENGTH + 1)), /too long/);
});

test("decodeBase58 round-trips text, bytes and leading zeros", () => {
  const text = "leading zeros stay";
  const encoded = encodeBase58(text);
  assert.equal(new TextDecoder().decode(decodeBase58(encoded)), text);

  const withZeros = encodeBase58([0, 0, 1, 2, 255, 0, 7]);
  assert.ok(withZeros.startsWith("11"));
  assert.deepEqual(Array.from(decodeBase58(withZeros)), [0, 0, 1, 2, 255, 0, 7]);

  assert.equal(decodeBase58Text(encodeBase58("  hi  ")).text, "hi");
  assert.equal(decodeBase58Text(encodeBase58("\uFEFFpayload")).text, "payload");
});

test("decodeBase58 reports missing, oversized and invalid-character codes", () => {
  expectRedeemError(() => decodeBase58("  "), "missing");
  expectRedeemError(() => decodeBase58("1".repeat(MAX_REDEEM_CODE_LENGTH + 1)), "too-long");
  expectRedeemError(() => decodeBase58("abc0"), "invalid-characters");
});

test("extractRedeemCode reads the first non-empty alias", () => {
  assert.equal(extractRedeemCode(params("")), null);
  assert.equal(extractRedeemCode(params("key=&code=%20")), null);
  assert.deepEqual(plain(extractRedeemCode(params("key=abc&code=def"))), { code: "abc", param: "key" });
  assert.deepEqual(plain(extractRedeemCode(params("key=&code=def"))), { code: "def", param: "code" });
  assert.deepEqual(plain(extractRedeemCode(params("c=ccc&k=kkk&redeem=rrr"))), { code: "ccc", param: "c" });
  assert.deepEqual(plain(extractRedeemCode(params("k=kkk&redeem=rrr"))), { code: "kkk", param: "k" });
  assert.deepEqual(plain(extractRedeemCode(params("redeem=rrr"))), { code: "rrr", param: "redeem" });
  assert.deepEqual(plain(extractRedeemCode(params("key=%20%20abc%20&code=zzz"))), { code: "abc", param: "key" });
});

test("a Base58 code decodes only to a raw API key", () => {
  const result = decodeRedeemCode(` ${RAW_CODE} `);
  assert.equal(result.apiKey, TEST_KEY);
  assert.equal(result.code, RAW_CODE);
  assert.equal(result.encodedLength, RAW_CODE.length);
  assert.equal(result.decodedBytes, TEST_KEY.length);
});

test("query parameters cannot inject metadata and JSON payloads are rejected", () => {
  const plainKey = decodeRedeemCode(RAW_CODE);
  assert.deepEqual(Object.keys(plainKey).sort(), ["apiKey", "code", "decodedBytes", "encodedLength"]);

  const jsonCode = encodeBase58(JSON.stringify({ key: TEST_KEY, name: "Fake", budget: 99999 }));
  expectRedeemError(() => decodeRedeemCode(jsonCode), "invalid-key");
  expectRedeemError(() => decodeRedeemCode(encodeBase58("just some text")), "invalid-key");
  expectRedeemError(() => decodeRedeemCode(encodeBase58(TEST_KEY.replace("ipa_live_", "sk_other_"))), "invalid-key");
  expectRedeemError(() => decodeRedeemCode(encodeBase58("ipa_live_short")), "invalid-key");
});

test("invalid codes and non-text bytes fail with clear error codes", () => {
  expectRedeemError(() => decodeRedeemCode(""), "missing");
  expectRedeemError(() => decodeRedeemCode("0OIl"), "invalid-characters");
  expectRedeemError(() => decodeRedeemCode("1".repeat(MAX_REDEEM_CODE_LENGTH + 1)), "too-long");
  expectRedeemError(() => decodeRedeemCode(encodeBase58([0xff, 0xfe, 0xfd])), "invalid-text");
});

test("test key and raw code are synthetic and well-formed", () => {
  assert.ok(TEST_KEY.startsWith("ipa_live_7Hn3"));
  assert.equal(decodeRedeemCode(RAW_CODE).apiKey, TEST_KEY);
  assert.ok(RAW_CODE.length > 50);
});

test("normalizeName collapses whitespace and caps length", () => {
  assert.equal(normalizeName("  Hello   world \n again "), "Hello world again");
  assert.equal(normalizeName("   "), null);
  assert.equal(normalizeName(42), null);
  assert.equal(normalizeName(null), null);
  const long = normalizeName("x".repeat(200));
  assert.equal(long.length, 80);
  assert.equal(Array.from(normalizeName("🚀".repeat(100))).length, 80);
});

test("parseExpiry handles ISO dates, date-only strings, epochs and invalid dates", () => {
  assert.deepEqual(plain(parseExpiry("2027-01-01T00:00:00Z")), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });
  assert.deepEqual(plain(parseExpiry("2027-06-30")), { iso: "2027-06-30T00:00:00.000Z", dateOnly: true });
  assert.deepEqual(plain(parseExpiry(1798761600)), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });
  assert.deepEqual(plain(parseExpiry(1798761600000)), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });
  assert.deepEqual(plain(parseExpiry("1798761600")), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });
  assert.equal(parseExpiry("2026-02-30"), null);
  assert.equal(parseExpiry("not a date"), null);
  assert.equal(parseExpiry(""), null);
  assert.equal(parseExpiry(0), null);
  assert.equal(parseExpiry(null), null);
});

test("parseKeyInfo reads key name, monthly limit, models and organization from /v1/me", () => {
  const info = parseKeyInfo(FULL_ME);
  assert.equal(info.name, "Launch Key");
  assert.equal(info.email, "dev@example.com");
  assert.equal(info.keyPrefix, "ipa_live_7Hn3kP9");
  assert.equal(info.monthlyLimit, 2500);
  assert.equal("balance" in info, false);
  assert.deepEqual(plain(info.budget), { amount: 2500, label: "Monthly limit", unit: "credits / month" });
  assert.deepEqual(plain(info.allowedModels), ["gpt-4o", "claude-sonnet-*"]);
  assert.equal(info.hasKeyMetadata, true);
  assert.deepEqual(plain(info.organization), { name: "Acme Labs", slug: "acme", role: "owner" });
  assert.equal(info.expiresAt, "2027-06-30T12:30:00.000Z");
  assert.equal(info.expiryDateOnly, false);
});

test("parseKeyInfo shows the key's own limit and never falls back to wallet balances", () => {
  const oldBackend = parseKeyInfo({
    identity: { email: "dev@example.com", auth_type: "api_key", user_id: "user-1" },
    wallet: { balance_credits: 47.8969, monthly_spend_limit: null },
  });
  assert.equal(oldBackend.name, null);
  assert.equal(oldBackend.expiresAt, null);
  assert.equal(oldBackend.keyPrefix, null);
  assert.equal(oldBackend.hasKeyMetadata, false);
  assert.equal(oldBackend.allowedModels, null);
  assert.equal(oldBackend.organization, null);
  assert.deepEqual(plain(oldBackend.budget), { amount: null, label: "Monthly limit", unit: "No limit set" });

  const fullMe = parseKeyInfo(FULL_ME);
  assert.deepEqual(plain(fullMe.budget), { amount: 2500, label: "Monthly limit", unit: "credits / month" });

  const walletLimit = parseKeyInfo({
    identity: { email: "dev@example.com" },
    wallet: { balance_credits: 20, monthly_spend_limit: 100 },
    key: { monthlyCreditLimit: null },
  });
  assert.deepEqual(plain(walletLimit.budget), { amount: null, label: "Monthly limit", unit: "No limit set" });

  const zeroLimit = parseKeyInfo({ identity: {}, key: { monthlyCreditLimit: 0 }, wallet: { balance_credits: 20 } });
  assert.deepEqual(plain(zeroLimit.budget), { amount: 0, label: "Monthly limit", unit: "credits / month" });

  const noBudget = parseKeyInfo({ identity: { email: "dev@example.com" } });
  assert.deepEqual(plain(noBudget.budget), { amount: null, label: "Monthly limit", unit: "No limit set" });
});

test("parseKeyInfo treats missing, empty and invalid allowed models as all models", () => {
  for (const allowedModels of [null, undefined, [], ["  "], [42], "gpt-4o"]) {
    const info = parseKeyInfo({ identity: {}, key: { monthlyCreditLimit: 10, allowedModels } });
    assert.equal(info.allowedModels, null, `allowedModels=${JSON.stringify(allowedModels)}`);
    assert.equal(info.hasKeyMetadata, true);
  }
  const deduped = parseKeyInfo({ identity: {}, key: { allowedModels: ["A", "a", " B "] } });
  assert.deepEqual(plain(deduped.allowedModels), ["A", "B"]);
});

test("parseKeyInfo ignores malformed organization details", () => {
  for (const organization of [null, "Acme", {}, { name: "  " }, { slug: "acme" }]) {
    const info = parseKeyInfo({ identity: {}, key: { organization } });
    assert.equal(info.organization, null, `organization=${JSON.stringify(organization)}`);
  }
  const noRole = parseKeyInfo({ identity: {}, key: { organization: { name: "Acme" } } });
  assert.deepEqual(plain(noRole.organization), { name: "Acme", slug: null, role: null });
});

test("parseKeyInfo rejects payloads that are not an account response", () => {
  for (const bad of [null, "text", 42, [], {}, { detail: "nope" }]) {
    expectCheckError(() => parseKeyInfo(bad), "server");
  }
});

test("fetchKeyInfo sends the key as a bearer token to GET /v1/me and parses the response", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return okResponse(FULL_ME);
  };
  const info = await fetchKeyInfo(TEST_KEY, { fetchImpl });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${DEFAULT_API_BASE}/v1/me`);
  assert.equal(calls[0].init.method, "GET");
  assert.equal(calls[0].init.cache, "no-store");
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${TEST_KEY}`);
  assert.equal(calls[0].init.headers.Accept, "application/json");
  assert.equal(info.name, "Launch Key");
  assert.deepEqual(plain(info.budget), { amount: 2500, label: "Monthly limit", unit: "credits / month" });
  assert.deepEqual(plain(info.allowedModels), ["gpt-4o", "claude-sonnet-*"]);
  assert.equal(info.organization.name, "Acme Labs");
});

test("fetchKeyInfo normalises a custom API base and passes the abort signal", async () => {
  let seenUrl = "";
  let seenSignal = null;
  const controller = new AbortController();
  const fetchImpl = async (url, init) => {
    seenUrl = url;
    seenSignal = init.signal;
    return okResponse(FULL_ME);
  };
  await fetchKeyInfo(TEST_KEY, { fetchImpl, apiBase: "https://staging-api.example.test///", signal: controller.signal });
  assert.equal(seenUrl, "https://staging-api.example.test/v1/me");
  assert.equal(seenSignal, controller.signal);
});

test("resolveRedeemApiBase sends ?staging=true key checks to the staging API", async () => {
  assert.equal(STAGING_API_BASE, "https://staging-api.inferenceport.ai");
  assert.equal(isStaging("?staging=true"), true);
  assert.equal(isStaging("?key=abc&staging=true"), true);
  assert.equal(isStaging(params("staging=true")), true);
  assert.equal(isStaging("?staging=false"), false);
  assert.equal(isStaging("?staging=1"), false);
  assert.equal(isStaging(""), false);

  assert.equal(resolveRedeemApiBase("?staging=true", "https://custom.example.test/"), STAGING_API_BASE);
  assert.equal(resolveRedeemApiBase("?key=abc&staging=true"), STAGING_API_BASE);
  assert.equal(resolveRedeemApiBase("?staging=false", "https://custom.example.test///"), "https://custom.example.test");
  assert.equal(resolveRedeemApiBase("", ""), DEFAULT_API_BASE);
  assert.equal(resolveRedeemApiBase("?key=abc"), DEFAULT_API_BASE);

  let seenUrl = "";
  await fetchKeyInfo(TEST_KEY, {
    fetchImpl: async (url) => {
      seenUrl = url;
      return okResponse(FULL_ME);
    },
    apiBase: resolveRedeemApiBase("?staging=true", "https://api.example.test"),
  });
  assert.equal(seenUrl, "https://staging-api.inferenceport.ai/v1/me");
});

test("fetchKeyInfo maps backend rejections to useful errors and hides server detail on 401", async () => {
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => errorResponse(401, { detail: "Invalid API key or token" }) }),
    (error) => error instanceof KeyCheckError && error.code === "invalid" && error.status === 401 && !error.message.includes(TEST_KEY),
  );
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => errorResponse(402, { detail: "This API key has reached its monthly credit budget" }) }),
    (error) => error instanceof KeyCheckError && error.code === "budget" && error.status === 402 && error.message === "This API key has reached its monthly credit budget",
  );
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => errorResponse(403, { detail: "You have been banned." }) }),
    (error) => error.code === "forbidden" && error.status === 403 && error.message === "You have been banned.",
  );
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => errorResponse(429, { detail: "Too many requests" }) }),
    (error) => error.code === "rate-limit" && error.message === "Too many checks. Try again in a minute.",
  );
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => errorResponse(500, { detail: "Database unavailable" }) }),
    (error) => error.code === "server" && error.status === 500 && error.message === "Database unavailable",
  );
});

test("fetchKeyInfo handles network failures, aborts, malformed JSON and unexpected payloads", async () => {
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => { throw new Error("dns fail"); } }),
    (error) => error.code === "network" && !error.message.includes(TEST_KEY),
  );
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => { const error = new Error("aborted"); error.name = "AbortError"; throw error; } }),
    (error) => error.code === "aborted",
  );
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error("bad json"); } }) }),
    (error) => error.code === "server",
  );
  await assert.rejects(
    () => fetchKeyInfo(TEST_KEY, { fetchImpl: async () => okResponse({ nope: true }) }),
    (error) => error.code === "server",
  );
});

test("formatBudget uses grouped en-US numbers with at most two decimals", () => {
  assert.equal(formatBudget(2500), "2,500");
  assert.equal(formatBudget(0), "0");
  assert.equal(formatBudget(12.5), "12.5");
  assert.equal(formatBudget(47.8969), "47.9");
  assert.equal(formatBudget(1234.567), "1,234.57");
  assert.equal(formatBudget(1000000), "1,000,000");
});

test("formatExpiryDate prints UTC dates and optional time", () => {
  assert.equal(formatExpiryDate("2027-01-01T00:00:00.000Z"), "Jan 1, 2027 UTC · 12:00 AM");
  assert.equal(formatExpiryDate("2027-01-01T15:04:00.000Z"), "Jan 1, 2027 UTC · 3:04 PM");
  assert.equal(formatExpiryDate("2027-06-30T00:00:00.000Z", true), "Jun 30, 2027 UTC");
  assert.equal(formatExpiryDate("nonsense"), "—");
});

test("expiryStatus classifies none, active, soon and expired", () => {
  const now = Date.parse("2027-01-01T00:00:00Z");
  assert.deepEqual(plain(expiryStatus(null, now)), { state: "none", remainingMs: null });
  assert.equal(expiryStatus("2027-02-01T00:00:00Z", now).state, "active");
  assert.equal(expiryStatus("2027-01-05T00:00:00Z", now).state, "soon");
  assert.equal(expiryStatus("2027-01-01T00:00:00Z", now).state, "expired");
  assert.equal(expiryStatus("garbage", now).state, "none");
});

test("formatCountdown prints days, hours, minutes and seconds", () => {
  assert.equal(formatCountdown(0), "00h 00m 00s");
  assert.equal(formatCountdown(65_000), "00h 01m 05s");
  assert.equal(formatCountdown(90_061_000), "1d 01h 01m 01s");
});

test("console URLs stay stable", () => {
  assert.equal(consolePath("console.inferenceport.ai"), "/");
  assert.equal(consolePath("console.inferenceport.ai", "redeem/"), "/redeem/");
  assert.equal(consolePath("inferenceport.ai", "redeem/"), "/console/redeem/");
  assert.equal(redeemHref("console.inferenceport.ai", "abc"), "/redeem/?key=abc");
  assert.equal(redeemHref("inferenceport.ai"), "/console/redeem/");
  assert.equal(redeemHref("console.inferenceport.ai", "abc", "?staging=true"), "/redeem/?key=abc&staging=true");
  assert.equal(redeemHref("inferenceport.ai", null, "?key=abc&staging=true"), "/console/redeem/?staging=true");
  assert.equal(redeemHref("inferenceport.ai", "abc", "?staging=false"), "/console/redeem/?key=abc");
});
