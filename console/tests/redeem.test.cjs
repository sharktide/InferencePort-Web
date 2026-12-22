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
  MAX_REDEEM_CODE_LENGTH,
  RedeemError,
  validateRedeemCode,
  extractRedeemCode,
  decodeBase58,
  decodeBase58Text,
  normalizeName,
  parseBudget,
  parseExpiry,
  decodeRedeemCode,
  formatCodeChunks,
  codeDensity,
  codeFingerprint,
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
// Values built inside the vm realm have different prototypes; normalize before deep equality.
const plain = (value) => JSON.parse(JSON.stringify(value));
const expectError = (fn, code) => {
  assert.throws(fn, (error) => error instanceof RedeemError && error.code === code);
};

test("validateRedeemCode accepts Base58 and rejects empty, oversized and ambiguous characters", () => {
  assert.equal(validateRedeemCode(RAW_CODE), null);
  assert.equal(validateRedeemCode(" \n\t "), "Paste a redeem code to continue.");
  assert.equal(validateRedeemCode(RAW_CODE), null);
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
  expectError(() => decodeBase58("  "), "missing");
  expectError(() => decodeBase58("1".repeat(MAX_REDEEM_CODE_LENGTH + 1)), "too-long");
  expectError(() => decodeBase58("abc0"), "invalid-characters");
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

test("a raw-key code decodes with empty metadata and no query params", () => {
  const result = decodeRedeemCode(` ${RAW_CODE} `);
  assert.equal(result.apiKey, TEST_KEY);
  assert.equal(result.code, RAW_CODE);
  assert.equal(result.name, null);
  assert.equal(result.budget, null);
  assert.equal(result.expiresAt, null);
  assert.equal(result.expiryDateOnly, false);
  assert.equal(result.format, "raw-key");
  assert.equal(result.encodedLength, RAW_CODE.length);
  assert.equal(result.decodedBytes, TEST_KEY.length);
});

test("query metadata and its aliases attach to a raw-key code", () => {
  const full = decodeRedeemCode(
    RAW_CODE,
    params("name=Launch+Key&budget=2500&expires=2027-06-30"),
  );
  assert.equal(full.name, "Launch Key");
  assert.equal(full.budget, 2500);
  assert.equal(full.expiresAt, "2027-06-30T00:00:00.000Z");
  assert.equal(full.expiryDateOnly, true);

  const aliases = decodeRedeemCode(
    RAW_CODE,
    params("label=Team+Pool&monthly_credit_limit=%242%2C500&expiry=2027-01-15T12%3A30%3A00Z"),
  );
  assert.equal(aliases.name, "Team Pool");
  assert.equal(aliases.budget, 2500);
  assert.equal(aliases.expiresAt, "2027-01-15T12:30:00.000Z");
  assert.equal(aliases.expiryDateOnly, false);

  const more = decodeRedeemCode(RAW_CODE, params("title=Big+Pool&credits=1.5m&exp=1798761600"));
  assert.equal(more.name, "Big Pool");
  assert.equal(more.budget, 1500000);
  assert.equal(more.expiresAt, "2027-01-01T00:00:00.000Z");

  const junk = decodeRedeemCode(RAW_CODE, params("budget=not-a-number&expires=never&name=%20%20"));
  assert.equal(junk.name, null);
  assert.equal(junk.budget, null);
  assert.equal(junk.expiresAt, null);
});

test("a JSON payload code carries key, name, budget and expiry", () => {
  const payload = {
    key: TEST_KEY,
    name: "Production Build",
    budget: 2500,
    expires: "2027-01-01T00:00:00Z",
  };
  const result = decodeRedeemCode(encodeBase58(JSON.stringify(payload)));
  assert.equal(result.apiKey, TEST_KEY);
  assert.equal(result.name, "Production Build");
  assert.equal(result.budget, 2500);
  assert.equal(result.expiresAt, "2027-01-01T00:00:00.000Z");
  assert.equal(result.format, "json");
  assert.equal(result.expiryDateOnly, false);
  assert.ok(result.encodedLength > RAW_CODE.length);
});

test("query parameters override matching JSON payload metadata", () => {
  const code = encodeBase58(
    JSON.stringify({ key: TEST_KEY, name: "Payload Name", budget: 100, expires: "2026-01-01T00:00:00Z" }),
  );
  const result = decodeRedeemCode(code, params("name=URL+Name&limit=5000&expires=2028-03-04"));
  assert.equal(result.name, "URL Name");
  assert.equal(result.budget, 5000);
  assert.equal(result.expiresAt, "2028-03-04T00:00:00.000Z");
  assert.equal(result.expiryDateOnly, true);

  // Non-empty invalid query values do not erase metadata that came from the payload.
  const kept = decodeRedeemCode(code, params("name=%20&budget=abc&expires=never"));
  assert.equal(kept.name, "Payload Name");
  assert.equal(kept.budget, 100);
  assert.equal(kept.expiresAt, "2026-01-01T00:00:00.000Z");
});

test("JSON field aliases are recognized", () => {
  const aliased = decodeRedeemCode(
    encodeBase58(
      JSON.stringify({
        apiKey: TEST_KEY,
        label: "  Aliased   key  ",
        monthlyCreditLimit: "3,000",
        expires_at: "2027-05-06T07:08:00Z",
      }),
    ),
  );
  assert.equal(aliased.apiKey, TEST_KEY);
  assert.equal(aliased.name, "Aliased key");
  assert.equal(aliased.budget, 3000);
  assert.equal(aliased.expiresAt, "2027-05-06T07:08:00.000Z");

  const snake = decodeRedeemCode(
    encodeBase58(JSON.stringify({ api_key: TEST_KEY, title: "Snake", creditLimit: 0, expiration: 1798761600 })),
  );
  assert.equal(snake.name, "Snake");
  assert.equal(snake.budget, 0);
  assert.equal(snake.expiresAt, "2027-01-01T00:00:00.000Z");
});

test("invalid payloads fail with clear error codes", () => {
  expectError(() => decodeRedeemCode(""), "missing");
  expectError(() => decodeRedeemCode("0OIl"), "invalid-characters");
  expectError(() => decodeRedeemCode("1".repeat(MAX_REDEEM_CODE_LENGTH + 1)), "too-long");
  expectError(() => decodeRedeemCode(encodeBase58(TEST_KEY.replace("ipa_live_", "sk_other_"))), "invalid-key");
  expectError(() => decodeRedeemCode(encodeBase58("just some text")), "invalid-key");
  expectError(() => decodeRedeemCode(encodeBase58("ipa_live_short")), "invalid-key");
  expectError(() => decodeRedeemCode(encodeBase58("{\"key\":\"ipa_live_12345678\"")), "invalid-payload");
  expectError(() => decodeRedeemCode(encodeBase58("[1,2,3]")), "invalid-key"); // not object-shaped
  expectError(() => decodeRedeemCode(encodeBase58("{\"name\":\"No key\"}")), "invalid-payload");
  expectError(() => decodeRedeemCode(encodeBase58("{\"key\":123}")), "invalid-payload");
  expectError(() => decodeRedeemCode(encodeBase58("{\"key\":\"not-a-key\"}")), "invalid-key");
  expectError(() => decodeRedeemCode(encodeBase58([0xff, 0xfe, 0xfd])), "invalid-text");
});

test("test key and raw code are synthetic and well-formed", () => {
  // Guard against accidentally committing a real key fixture.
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
  assert.equal(Array.from(normalizeName("🚀".repeat(100))).length, 80); // 80 code points, not UTF-16 units
});

test("parseBudget accepts numbers, formatted strings and suffixes", () => {
  assert.equal(parseBudget(2500), 2500);
  assert.equal(parseBudget(0), 0);
  assert.equal(parseBudget("2500"), 2500);
  assert.equal(parseBudget("2,500"), 2500);
  assert.equal(parseBudget("$2,500"), 2500);
  assert.equal(parseBudget(" 2_500 credits "), 2500);
  assert.equal(parseBudget("2500 USD"), 2500);
  assert.equal(parseBudget("1.5m"), 1500000);
  assert.equal(parseBudget("2k"), 2000);
  assert.equal(parseBudget("0.25b"), 250000000);
  assert.equal(parseBudget(".5"), 0.5);
  assert.equal(parseBudget("12.5"), 12.5);
  assert.equal(parseBudget(1e15), 1e15);

  assert.equal(parseBudget(-1), null);
  assert.equal(parseBudget(-0.01), null);
  assert.equal(parseBudget(Infinity), null);
  assert.equal(parseBudget(NaN), null);
  assert.equal(parseBudget(1e16), null);
  assert.equal(parseBudget("1.5x"), null);
  assert.equal(parseBudget("abc"), null);
  assert.equal(parseBudget(""), null);
  assert.equal(parseBudget("$"), null);
  assert.equal(parseBudget(null), null);
  assert.equal(parseBudget({}), null);
});

test("parseExpiry handles ISO dates, date-only strings, epochs and invalid dates", () => {
  assert.deepEqual(plain(parseExpiry("2027-01-01T00:00:00Z")), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });
  assert.deepEqual(plain(parseExpiry("2027-06-30")), { iso: "2027-06-30T00:00:00.000Z", dateOnly: true });
  assert.deepEqual(plain(parseExpiry(1798761600)), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });
  assert.deepEqual(plain(parseExpiry(1798761600000)), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });
  assert.deepEqual(plain(parseExpiry("1798761600")), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });
  assert.deepEqual(plain(parseExpiry("2027-01-01T02:30:00+02:30")), { iso: "2027-01-01T00:00:00.000Z", dateOnly: false });

  assert.equal(parseExpiry("2026-02-30"), null); // JS Date would roll this to March
  assert.equal(parseExpiry("2027-13-01"), null);
  assert.equal(parseExpiry("not a date"), null);
  assert.equal(parseExpiry(""), null);
  assert.equal(parseExpiry("   "), null);
  assert.equal(parseExpiry(0), null);
  assert.equal(parseExpiry(-5), null);
  assert.equal(parseExpiry(NaN), null);
  assert.equal(parseExpiry(null), null);
  assert.equal(parseExpiry({}), null);
});

test("formatBudget uses grouped en-US numbers with at most two decimals", () => {
  assert.equal(formatBudget(2500), "2,500");
  assert.equal(formatBudget(0), "0");
  assert.equal(formatBudget(12.5), "12.5");
  assert.equal(formatBudget(1234.567), "1,234.57");
  assert.equal(formatBudget(1000000), "1,000,000");
  assert.equal(formatBudget(0.005), "0.01");
});

test("formatExpiryDate prints UTC dates and optional time", () => {
  assert.equal(formatExpiryDate("2027-01-01T00:00:00.000Z"), "Jan 1, 2027 UTC · 12:00 AM");
  assert.equal(formatExpiryDate("2027-01-01T00:00:00.000Z", true), "Jan 1, 2027 UTC");
  assert.equal(formatExpiryDate("2027-01-01T14:05:00.000Z"), "Jan 1, 2027 UTC · 2:05 PM");
  assert.equal(formatExpiryDate("2027-12-31T12:00:00.000Z"), "Dec 31, 2027 UTC · 12:00 PM");
  assert.equal(formatExpiryDate("2027-07-04T09:07:00.000Z"), "Jul 4, 2027 UTC · 9:07 AM");
  assert.equal(formatExpiryDate("not-a-date"), "—");
});

test("expiryStatus classifies none, active, soon and expired", () => {
  const now = Date.parse("2026-12-22T00:00:00Z");
  const day = 86400000;
  assert.deepEqual(plain(expiryStatus(null, now)), { state: "none", remainingMs: null });
  assert.deepEqual(plain(expiryStatus("bogus", now)), { state: "none", remainingMs: null });
  assert.deepEqual(plain(expiryStatus("2027-06-22T00:00:00Z", now)), {
    state: "active",
    remainingMs: Date.parse("2027-06-22T00:00:00Z") - now,
  });
  assert.equal(expiryStatus(new Date(now + 7 * day + 1000).toISOString(), now).state, "active");
  assert.equal(expiryStatus(new Date(now + 7 * day).toISOString(), now).state, "soon");
  assert.equal(expiryStatus(new Date(now + 1000).toISOString(), now).state, "soon");
  assert.equal(expiryStatus(new Date(now).toISOString(), now).state, "expired");
  assert.equal(expiryStatus(new Date(now - day).toISOString(), now).state, "expired");
});

test("formatCountdown shows days when present and floors partial seconds", () => {
  const second = 1000;
  assert.equal(formatCountdown(0), "00h 00m 00s");
  assert.equal(formatCountdown(-5000), "00h 00m 00s");
  assert.equal(formatCountdown(999), "00h 00m 00s");
  assert.equal(formatCountdown(59 * second + 999), "00h 00m 59s");
  assert.equal(formatCountdown((4 * 3600 + 22 * 60 + 9) * second), "04h 22m 09s");
  assert.equal(formatCountdown((12 * 86400 + 4 * 3600 + 22 * 60 + 9) * second + 750), "12d 04h 22m 09s");
  assert.equal(formatCountdown(3 * 86400 * second), "3d 00h 00m 00s");
});

test("formatCodeChunks strips whitespace and splits by size", () => {
  assert.deepEqual(plain(formatCodeChunks("ABCDEFGHIJ", 4)), ["ABCD", "EFGH", "IJ"]);
  assert.deepEqual(plain(formatCodeChunks("ABCDEFGHIJ", 5)), ["ABCDE", "FGHIJ"]);
  assert.deepEqual(plain(formatCodeChunks("AB CD\nEF", 2)), ["AB", "CD", "EF"]);
  assert.deepEqual(plain(formatCodeChunks("ABCDE", 0)), ["A", "B", "C", "D", "E"]);
  assert.deepEqual(plain(formatCodeChunks("ABCDE", -3)), ["A", "B", "C", "D", "E"]);
  assert.deepEqual(plain(formatCodeChunks("ABCDE", 1)), ["A", "B", "C", "D", "E"]);
  assert.deepEqual(plain(formatCodeChunks("   ", 4)), []);
  assert.deepEqual(plain(formatCodeChunks("", 4)), []);
});

test("codeDensity switches at 72 and 140 characters", () => {
  assert.deepEqual(plain(codeDensity(1)), { density: "xl", chunkSize: 4 });
  assert.deepEqual(plain(codeDensity(56)), { density: "xl", chunkSize: 4 });
  assert.deepEqual(plain(codeDensity(72)), { density: "xl", chunkSize: 4 });
  assert.deepEqual(plain(codeDensity(73)), { density: "compact", chunkSize: 5 });
  assert.deepEqual(plain(codeDensity(140)), { density: "compact", chunkSize: 5 });
  assert.deepEqual(plain(codeDensity(141)), { density: "dense", chunkSize: 8 });
  assert.deepEqual(plain(codeDensity(2048)), { density: "dense", chunkSize: 8 });
});

test("codeFingerprint is a stable FNV-1a serial in XXXX-XXXX form", () => {
  assert.equal(codeFingerprint("hello"), "4F9F-2CAB");
  assert.match(codeFingerprint(RAW_CODE), /^[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(codeFingerprint(RAW_CODE), codeFingerprint(RAW_CODE));
  assert.notEqual(codeFingerprint(RAW_CODE), codeFingerprint(`${RAW_CODE}x`));
});

test("consolePath and redeemHref follow the host", () => {
  assert.equal(consolePath("inferenceport.ai"), "/console/");
  assert.equal(consolePath("inferenceport.ai", "redeem/"), "/console/redeem/");
  assert.equal(consolePath("inferenceport.ai", "/billing/"), "/console/billing/");
  assert.equal(consolePath("console.inferenceport.ai"), "/");
  assert.equal(consolePath("console.inferenceport.ai", "redeem/"), "/redeem/");
  assert.equal(consolePath("www.inferenceport.ai", "docs/"), "/console/docs/");
  assert.equal(consolePath("localhost", "billing/"), "/console/billing/");

  assert.equal(redeemHref("inferenceport.ai"), "/console/redeem/");
  assert.equal(redeemHref("console.inferenceport.ai"), "/redeem/");
  assert.equal(redeemHref("console.inferenceport.ai", RAW_CODE), `/redeem/?key=${RAW_CODE}`);
  assert.equal(redeemHref("console.inferenceport.ai", "a b&c"), "/redeem/?key=a%20b%26c");
  assert.equal(redeemHref("inferenceport.ai", ""), "/console/redeem/");
  assert.equal(redeemHref("inferenceport.ai", null), "/console/redeem/");
});
