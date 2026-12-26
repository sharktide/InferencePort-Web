#!/usr/bin/env node
/*
 * Writes one static page per model into <outDir>/models/, from the public
 * model catalog (GET /v1/models). Called by build.sh and build.ps1.
 *
 *   node tools/build-model-pages.cjs dist
 *
 * Environment:
 *   MODELS_CATALOG_URL   catalog to read (default: the production API)
 *   MODELS_CATALOG_FILE  read a saved catalog response instead of fetching
 *   MODELS_MIN_COUNT     fail the build below this many models (default 100)
 *   SKIP_MODEL_PAGES=1   build the rest of the site without model pages
 *
 * Only the fields named in this file are ever written to a page.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://inferenceport.ai";
const API = "https://api.inferenceport.ai";
const DEFAULT_CATALOG = `${API}/v1/models`;

const KINDS = [
  ["text", "Text"], ["image", "Image"], ["video", "Video"], ["audio", "Audio"],
  ["3d", "3D"], ["embedding", "Embeddings"], ["decision", "Decision"], ["realtime", "Realtime"],
];
const KIND_LABEL = Object.fromEntries(KINDS);
// The same names as they read before the word "model".
const KIND_NOUN = { text: "Text", image: "Image", video: "Video", audio: "Audio", "3d": "3D", embedding: "Embedding", decision: "Decision", realtime: "Realtime" };

const PUBLISHER_NAMES = {
  "alibaba": "Alibaba", "amazon": "Amazon", "anthropic": "Anthropic", "assemblyai": "AssemblyAI",
  "baidu": "Baidu", "baseten": "Baseten", "black-forest-labs": "Black Forest Labs", "bytedance": "ByteDance",
  "cloudflare": "Cloudflare", "cohere": "Cohere", "deepseek": "DeepSeek", "elevenlabs": "ElevenLabs",
  "fireworks": "Fireworks AI", "fish-audio": "Fish Audio", "google": "Google", "heygen": "HeyGen",
  "hexgrad": "Hexgrad", "hindsight-ai": "Hindsight AI", "ideogram": "Ideogram", "inception": "Inception Labs",
  "inferenceport-ai": "InferencePort AI", "inworld": "Inworld", "klingai": "Kling AI", "kt": "KT",
  "lightricks": "Lightricks", "liquid": "Liquid AI", "meshy": "Meshy", "meta": "Meta", "meta-llama": "Meta",
  "microsoft": "Microsoft", "minimax": "MiniMax", "mistralai": "Mistral AI", "moonshotai": "Moonshot AI",
  "nace-ai": "NACE AI", "nex-agi": "Nex AGI", "nvidia": "NVIDIA", "openai": "OpenAI",
  "particle-ai": "Particle", "perplexity": "Perplexity", "pixverse": "PixVerse", "pruna": "Pruna AI",
  "qwen": "Qwen", "recraft": "Recraft", "sesame": "Sesame", "stability-ai": "Stability AI",
  "tencent": "Tencent", "thinkingmachines": "Thinking Machines Lab", "togethercomputer": "Together AI",
  "typesafe": "TypeSafe AI", "upstage": "Upstage", "vast-ai": "VAST AI", "vidu": "Vidu", "wan": "Wan",
  "x-ai": "xAI", "xiaomi": "Xiaomi", "z-ai": "Z.ai", "zyphra": "Zyphra",
};

/* The provider list uses the marketplace's filter, which leaves gateways out.
   This applies the same rule to free text such as descriptions. */
const GATEWAY_WORDS = /openrouter|pollinations|gpu\.ai|gpuai|piapi|experiential\s?labs|vast\.ai|vercel/i;

// ---------------------------------------------------------------- helpers

const esc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const jsonLd = (value) => JSON.stringify(value).replace(/</g, "\\u003c");

const list = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === "string" || typeof v === "number") : []);

const num = (value) => {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const positive = (value) => {
  const n = num(value);
  return n !== null && n > 0 ? n : null;
};

function money(value) {
  if (value === 0) return "$0";
  const decimals = Math.min(10, Math.max(2, 3 - Math.floor(Math.log10(value))));
  let text = value.toFixed(decimals);
  if (decimals > 2) text = text.replace(/(\.\d{2}\d*?)0+$/, "$1");
  const [whole, fraction] = text.split(".");
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`;
}

const count = (value) => Number(value).toLocaleString("en-US");

function compactTokens(value) {
  if (value >= 1e6) return `${+(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `${+(value / 1e3).toFixed(0)}K`;
  return String(value);
}

const titleCase = (slug) => slug.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
const words = (value) => String(value).replace(/_/g, " ");

const safeSegment = (value) => String(value).toLowerCase()
  .replace(/[^a-z0-9._-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "");

function loadProviderFilter() {
  const source = fs.readFileSync(path.join(ROOT, "scripts/marketplace-providers.js"), "utf8");
  const window = {};
  const document = { readyState: "loading", addEventListener() {}, documentElement: { getAttribute: () => "light" } };
  vm.runInNewContext(source, { window, document });
  return window.InferencePortMarketplaceProviders.normalizeProviders;
}

// ---------------------------------------------------------------- catalog

function kindOf(model) {
  const type = String(model.type || "").toLowerCase();
  if (KIND_LABEL[type]) return type;
  const out = list(model.output_modalities);
  for (const kind of ["embedding", "3d", "image", "video", "audio"]) if (out.includes(kind)) return kind;
  return "text";
}

function publicDescription(model) {
  if (typeof model.description !== "string") return "";
  return model.description.replace(/\s+/g, " ").trim()
    .split(/(?<=[.!?])\s+/).filter((sentence) => !GATEWAY_WORDS.test(sentence)).join(" ");
}

function identify(model) {
  const id = String(model.id);
  const qualified = [id, ...list(model.aliases).map(String)]
    .find((name) => /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i.test(name) && !GATEWAY_WORDS.test(name));
  const domain = String(model.publisher_url || "").replace(/^www\./, "").split(".")[0];
  const publisher = safeSegment(qualified ? qualified.split("/")[0] : domain || "other") || "other";
  const slug = safeSegment(id.includes("/") ? id.slice(id.indexOf("/") + 1) : id);
  return { id, qualified, publisher, slug };
}

function prepare(catalog) {
  const normalizeProviders = loadProviderFilter();
  const seen = new Set();
  const models = [];
  for (const raw of catalog) {
    if (!raw || typeof raw !== "object" || raw.is_ready === false) continue;
    // The ID goes into URLs and copy-paste shell commands, so keep it strict.
    if (typeof raw.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/:@-]*$/.test(raw.id)) continue;
    const ids = identify(raw);
    if (!ids.slug) continue;
    const url = `/models/${ids.publisher}/${ids.slug}`;
    if (seen.has(url)) continue;
    seen.add(url);
    const name = String(raw.name || raw.id).replace(/\s+/g, " ").trim();
    models.push({
      raw, ...ids, url, name,
      kind: kindOf(raw),
      publisherName: PUBLISHER_NAMES[ids.publisher] || titleCase(ids.publisher),
      description: publicDescription(raw),
      providers: normalizeProviders(raw.providers),
    });
  }
  const names = new Map();
  for (const m of models) names.set(m.name, (names.get(m.name) || 0) + 1);
  for (const m of models) m.title = names.get(m.name) > 1 ? `${m.name} (${m.id})` : m.name;
  return models;
}

// ---------------------------------------------------------------- pricing

/* Each rate is { label, value, unit }: value in USD per the unit named. */
function ratesOf(raw, kind) {
  const rates = [];
  const add = (label, value, unit) => {
    const n = positive(value);
    if (n !== null) rates.push({ label, value: n, unit });
  };
  const p = raw.pricing || {};
  const perMillion = (value) => (num(value) === null ? null : Number(value) * 1e6);
  const tokens = p.token_pricing || raw.token_pricing || {};

  if (kind === "text") {
    add("Input", perMillion(p.prompt), "per 1M tokens");
    add("Output", perMillion(p.completion), "per 1M tokens");
    add("Cached input", perMillion(p.input_cache_read), "per 1M tokens");
    add("Request", p.request, "per request");
  } else if (kind === "embedding" || kind === "decision") {
    add("Input", raw.input_pricing_per_million_tokens ?? perMillion(p.prompt), "per 1M tokens");
    add("Output", perMillion(p.completion), "per 1M tokens");
  } else if (kind === "image") {
    add("Image", p.image, "per image");
    add("Request", p.request, "per request");
    add("Text input", tokens.text_in, "per 1M tokens");
    add("Image input", tokens.image_in, "per 1M tokens");
    add("Image output", tokens.image_out, "per 1M tokens");
  } else if (kind === "video") {
    add("Video", raw.price_per_second ?? p.request, "per second");
  } else if (kind === "3d") {
    const tiers = raw.price_tiers && typeof raw.price_tiers === "object" ? Object.entries(raw.price_tiers) : [];
    if (tiers.length) for (const [tier, value] of tiers) add(`${titleCase(tier)} quality`, value, "per model");
    else add("3D model", p.request, "per model");
  } else if (kind === "audio") {
    const unit = raw.billing_unit;
    if (unit === "input_chars") add("Text in", raw.price_per_1k_chars, "per 1,000 characters");
    else if (unit === "input_bytes") add("Text in", raw.price_per_million_bytes, "per 1M bytes");
    else if (unit === "input_seconds") {
      const second = positive(raw.input_price_per_second) ?? positive(p.request);
      add("Audio in", second === null ? null : second * 3600, "per hour");
    } else if (unit === "seconds") {
      add("Audio out", raw.price_per_second ?? p.request, "per second");
      add("Reference audio", raw.input_price_per_second, "per second");
    } else if (unit === "video_seconds") add("Video scored", raw.price_per_second ?? p.request, "per second");
    else if (unit === "request") add("Request", raw.price_per_request ?? p.request, "per request");
    else if (unit === "audio_tokens") {
      const names = {
        prompt_text_tokens: "Text input", prompt_audio_tokens: "Audio input",
        completion_text_tokens: "Text output", completion_audio_tokens: "Audio output",
      };
      for (const [key, value] of Object.entries(raw.audio_usage_pricing || {})) {
        if (names[key]) add(names[key], perMillion(value), "per 1M tokens");
      }
    }
    add("Video to audio", raw.video_to_audio_price_per_second, "per second");
    add("Dubbing", raw.dubbing_price_per_second, "per second");
    add("Stem separation", raw.separation_price_per_second_per_track, "per second, per track");
  } else if (kind === "realtime") {
    const r = raw.realtime_pricing_per_million_tokens || {};
    for (const [key, label] of [
      ["text_in", "Text input"], ["cached_text_in", "Cached text input"], ["audio_in", "Audio input"],
      ["cached_audio_in", "Cached audio input"], ["image_in", "Image input"], ["cached_image_in", "Cached image input"],
      ["text_out", "Text output"], ["audio_out", "Audio output"],
    ]) add(label, r[key], "per 1M tokens");
    const second = positive(raw.input_price_per_second);
    add("Streamed audio", second === null ? null : second * 3600, "per hour");
    add("Text in", raw.price_per_1k_chars, "per 1,000 characters");
  }
  return rates;
}

const rateText = (rate) => `${money(rate.value)} ${rate.unit}`;

/* The one-line price used in titles, tables and descriptions. */
function headline(model, rates = ratesOf(model.raw, model.kind)) {
  if (!rates.length) return model.raw.is_free === true ? "Free" : "See the console";
  const by = (label) => rates.find((r) => r.label === label);
  if (model.kind === "text" && by("Input") && by("Output")) {
    return `${money(by("Input").value)} input, ${money(by("Output").value)} output per 1M tokens`;
  }
  const first = by("Image output") || by("Audio output") || rates[0];
  if (model.kind === "3d" && rates.length > 1) {
    const values = rates.map((r) => r.value);
    return `${money(Math.min(...values))} to ${money(Math.max(...values))} per model`;
  }
  return first === rates[0] && rates.length === 1 ? rateText(first) : `${first.label}: ${rateText(first)}`;
}

/* Worked examples, only where the bill follows from the listed rates alone. */
function costExample(model) {
  const rates = ratesOf(model.raw, model.kind);
  const find = (label) => rates.find((r) => r.label === label)?.value;
  const byUnit = (unit) => rates.find((r) => r.unit === unit)?.value;
  const { raw, kind } = model;
  if (kind === "text" && find("Input") && find("Output")) {
    return `1,000 requests with 2,000 input tokens and 500 output tokens each cost ${money(2 * find("Input") + 0.5 * find("Output"))}.`;
  }
  if (kind === "embedding" && find("Input")) {
    return `Embedding 10,000 passages of 500 tokens each (5M tokens) costs ${money(5 * find("Input"))}.`;
  }
  if (kind === "decision" && find("Input")) {
    return `100,000 decisions on 200 input tokens each (20M tokens) cost ${money(20 * find("Input"))}.`;
  }
  if (kind === "image" && find("Image")) return `100 images cost ${money(100 * find("Image"))}.`;
  if (kind === "video" && find("Video")) {
    const seconds = clipSeconds(raw);
    return `A ${seconds}-second clip costs ${money(seconds * find("Video"))}. 100 such clips cost ${money(100 * seconds * find("Video"))}.`;
  }
  if (kind === "3d" && rates.length) {
    return `10 models cost ${money(10 * rates[0].value)}${rates.length > 1 ? ` at ${rates[0].label.toLowerCase()}` : ""}.`;
  }
  if (kind === "audio") {
    if (byUnit("per 1,000 characters")) return `100,000 characters of speech cost ${money(100 * byUnit("per 1,000 characters"))}.`;
    if (byUnit("per 1M bytes")) return `10 MB of input text costs ${money(10 * byUnit("per 1M bytes"))}.`;
    if (byUnit("per hour")) return `100 hours of audio cost ${money(100 * byUnit("per hour"))}.`;
    if (find("Audio out")) return `A 60-second clip costs ${money(60 * find("Audio out"))}.`;
    if (find("Video scored")) return `Adding sound to a 30-second video costs ${money(30 * find("Video scored"))}.`;
    if (find("Request")) return `100 requests cost ${money(100 * find("Request"))}.`;
  }
  if (kind === "realtime") {
    if (byUnit("per hour")) return `100 hours of streamed audio cost ${money(100 * byUnit("per hour"))}.`;
    if (find("Audio input") && find("Audio output")) {
      return `100,000 audio tokens in and 100,000 out cost ${money(0.1 * (find("Audio input") + find("Audio output")))}.`;
    }
  }
  return "";
}

function clipSeconds(raw) {
  const allowed = list(raw.allowed_durations).map(Number);
  const preferred = positive(raw.default_duration_seconds) ?? allowed[0] ?? Math.max(5, positive(raw.min_duration_seconds) ?? 0);
  return Math.min(preferred, positive(raw.max_duration_seconds) ?? preferred);
}

// ---------------------------------------------------------------- facts

function facts(model) {
  const raw = model.raw;
  const rows = [
    ["Model ID", model.id],
    ["Publisher", model.publisherName],
    ["Type", KIND_LABEL[model.kind]],
  ];
  if (model.qualified && model.qualified !== model.id) rows.splice(1, 0, ["Also accepted", model.qualified]);
  const add = (label, value) => {
    const text = Array.isArray(value) ? value.map(words).join(", ") : value;
    if (text !== null && text !== undefined && text !== "") rows.push([label, String(text)]);
  };
  const tokens = (value) => (positive(value) === null ? "" : `${count(value)} tokens`);
  add("Context window", tokens(raw.context_length));
  if (model.kind === "text") add("Max output", tokens(raw.max_output_length));
  add("Input", list(raw.input_modalities));
  add("Output", list(raw.output_modalities));
  add("Features", list(raw.supported_features));
  add("Uses", list(raw.capabilities));
  add("Parameters", list(raw.supported_sampling_parameters).length ? list(raw.supported_sampling_parameters) : list(raw.supported_parameters));
  if (model.kind === "video") {
    add("Longest clip", positive(raw.max_duration_seconds) === null ? "" : `${raw.max_duration_seconds} seconds`);
    add("Aspect ratios", list(raw.supported_ratios).join(", "));
    add("Resolution", typeof raw.resolution === "string" ? raw.resolution : "");
    add("Modes", list(raw.supported_modes));
  }
  if (model.kind === "embedding") {
    add("Dimensions", positive(raw.dimensions) === null ? "" : count(raw.dimensions));
    add("Max inputs per request", positive(raw.max_inputs) === null ? "" : count(raw.max_inputs));
  }
  add("Question types", list(raw.supported_question_types).join(", "));
  add("Output formats", list(raw.output_formats).length ? list(raw.output_formats) : list(raw.response_formats));
  add("Voices", list(raw.voices).join(", "));
  return rows;
}

// ---------------------------------------------------------------- code

const py = (value) => JSON.stringify(value, null, 4).replace(/\btrue\b/g, "True").replace(/\bfalse\b/g, "False").replace(/\bnull\b/g, "None");
const shellJson = (value) => JSON.stringify(value, null, 2).replace(/'/g, "'\\''");

/* A JSON POST in cURL, Python and JavaScript. `save` names the file a binary
   response is written to; without it the JSON response is printed. */
function jsonSamples(endpoint, body, save) {
  const curl = [
    `curl ${API}${endpoint} \\`,
    `  -H "Authorization: Bearer $INFERENCEPORT_API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '${shellJson(body)}'${save ? ` \\\n  -o ${save}` : ""}`,
  ].join("\n");
  const python = [
    "import os", "import requests", "",
    "response = requests.post(",
    `    "${API}${endpoint}",`,
    `    headers={"Authorization": f"Bearer {os.environ['INFERENCEPORT_API_KEY']}"},`,
    `    json=${py(body).replace(/\n/g, "\n    ")},`,
    ")",
    "response.raise_for_status()",
    save ? `open("${save}", "wb").write(response.content)` : "print(response.json())",
  ].join("\n");
  const javascript = [
    save ? 'import { writeFile } from "node:fs/promises";\n' : null,
    `const response = await fetch("${API}${endpoint}", {`,
    '  method: "POST",',
    "  headers: {",
    "    Authorization: `Bearer ${process.env.INFERENCEPORT_API_KEY}`,",
    '    "Content-Type": "application/json",',
    "  },",
    `  body: JSON.stringify(${JSON.stringify(body, null, 2).replace(/\n/g, "\n  ")}),`,
    "});",
    "if (!response.ok) throw new Error(await response.text());",
    save ? `await writeFile("${save}", Buffer.from(await response.arrayBuffer()));` : "console.log(await response.json());",
  ].filter((line) => line !== null).join("\n");
  return { curl, python, javascript };
}

function uploadSamples(endpoint, model, fields, save) {
  const all = { model: model.id, ...fields };
  const curl = [
    `curl ${API}${endpoint} \\`,
    `  -H "Authorization: Bearer $INFERENCEPORT_API_KEY" \\`,
    `  -F file=@input.mp3 \\`,
    Object.entries(all).map(([k, v]) => `  -F '${k}=${String(v).replace(/'/g, "'\\''")}'`).join(" \\\n") + (save ? ` \\\n  -o ${save}` : ""),
  ].join("\n");
  const python = [
    "import os", "import requests", "",
    "response = requests.post(",
    `    "${API}${endpoint}",`,
    `    headers={"Authorization": f"Bearer {os.environ['INFERENCEPORT_API_KEY']}"},`,
    `    files={"file": open("input.mp3", "rb")},`,
    `    data=${py(all).replace(/\n/g, "\n    ")},`,
    ")",
    "response.raise_for_status()",
    save ? `open("${save}", "wb").write(response.content)` : "print(response.json())",
  ].join("\n");
  const javascript = [
    `import { readFile${save ? ", writeFile" : ""} } from "node:fs/promises";`, "",
    "const form = new FormData();",
    'form.append("file", new Blob([await readFile("input.mp3")]), "input.mp3");',
    ...Object.entries(all).map(([k, v]) => `form.append(${JSON.stringify(k)}, ${JSON.stringify(String(v))});`),
    "",
    `const response = await fetch("${API}${endpoint}", {`,
    '  method: "POST",',
    "  headers: { Authorization: `Bearer ${process.env.INFERENCEPORT_API_KEY}` },",
    "  body: form,",
    "});",
    "if (!response.ok) throw new Error(await response.text());",
    save ? `await writeFile("${save}", Buffer.from(await response.arrayBuffer()));` : "console.log(await response.json());",
  ].join("\n");
  return { curl, python, javascript };
}

function chatSamples(model) {
  const messages = [{ role: "user", content: "Explain what a context window is in two sentences." }];
  const { curl } = jsonSamples("/v1/chat/completions", { model: model.id, messages });
  const python = [
    "import os", "from openai import OpenAI", "",
    `client = OpenAI(base_url="${API}/v1", api_key=os.environ["INFERENCEPORT_API_KEY"])`, "",
    "response = client.chat.completions.create(",
    `    model=${JSON.stringify(model.id)},`,
    `    messages=${py(messages).replace(/\n/g, "\n    ")},`,
    ")",
    "print(response.choices[0].message.content)",
  ].join("\n");
  const javascript = [
    'import OpenAI from "openai";', "",
    `const client = new OpenAI({ baseURL: "${API}/v1", apiKey: process.env.INFERENCEPORT_API_KEY });`, "",
    "const response = await client.chat.completions.create({",
    `  model: ${JSON.stringify(model.id)},`,
    `  messages: ${JSON.stringify(messages)},`,
    "});",
    "console.log(response.choices[0].message.content);",
  ].join("\n");
  return { curl, python, javascript };
}

function realtimeSamples(model) {
  const url = `${API.replace("https", "wss")}/v1/realtime?model=${encodeURIComponent(model.id)}`;
  const session = model.raw.default_session && typeof model.raw.default_session === "object" ? model.raw.default_session : null;
  const python = [
    "import asyncio", "import json", "import os", "import websockets", "",
    "async def main():",
    `    async with websockets.connect("${url}",`,
    `            additional_headers={"Authorization": f"Bearer {os.environ['INFERENCEPORT_API_KEY']}"}) as ws:`,
    session ? `        await ws.send(json.dumps({"type": "session.update", "session": ${py(session).replace(/\n/g, "\n        ")}}))` : null,
    "        async for message in ws:",
    '            print(json.loads(message)["type"])', "",
    "asyncio.run(main())",
  ].filter((line) => line !== null).join("\n");
  const javascript = [
    'import WebSocket from "ws";', "",
    `const ws = new WebSocket("${url}", {`,
    "  headers: { Authorization: `Bearer ${process.env.INFERENCEPORT_API_KEY}` },",
    "});",
    session ? `ws.on("open", () => ws.send(JSON.stringify({ type: "session.update", session: ${JSON.stringify(session, null, 2).replace(/\n/g, "\n")} })));` : null,
    'ws.on("message", (data) => console.log(JSON.parse(data).type));',
  ].filter((line) => line !== null).join("\n");
  return { python, javascript };
}

const IMAGE_URL = "https://example.com/input.png";

/* Returns { endpoint, samples, note } for the call this model answers. */
function quickstart(model) {
  const { raw, kind, id } = model;
  const make = (endpoint, samples, note = "") => ({ endpoint, samples, note });
  const json = (endpoint, body, save, note) => make(`POST ${endpoint}`, jsonSamples(endpoint, body, save), note);
  const upload = (endpoint, fields, save, note) => make(`POST ${endpoint}`, uploadSamples(endpoint, model, fields, save), note);

  if (kind === "text") return make("POST /v1/chat/completions", chatSamples(model));
  if (kind === "embedding") return json("/v1/embeddings", { model: id, input: "The quick brown fox jumps over the lazy dog." });
  if (kind === "decision") {
    const types = list(raw.supported_question_types);
    const question = !types.length || types.includes("noul")
      ? { type: "noul", instructions: "Is the customer requesting a refund?" }
      : { type: types[0], instructions: "Which team should handle this request?", criteria: { billing: "Charges and refunds", support: "Account questions" } };
    return json("/v1/systemone", { model: id, state: "I was charged twice. Please refund me.", questions: { refund: question } });
  }
  if (kind === "image") {
    const body = { model: id, prompt: "A lighthouse on a cliff at dawn" };
    if (/(^|-)edit($|-)/.test(id)) Object.assign(body, { prompt: "Make the sky a sunset", image_urls: [IMAGE_URL] });
    return json("/v1/images/generations", body, null, "Each result is in data[] as base64 (b64_json) or a URL.");
  }
  if (kind === "video") {
    return json("/v1/videos/generations", { model: id, prompt: "A paper boat drifting down a rainy street", duration: clipSeconds(raw) }, "video.mp4");
  }
  if (kind === "3d") {
    const body = { model: id, image_urls: [IMAGE_URL] };
    if (id.startsWith("sam-3d")) body.mask_url = "https://example.com/mask.png";
    return json("/v1/3d/generations", body, null,
      "The call returns a job_id. Poll GET /v1/3d/jobs/{job_id} until the status is completed.");
  }
  if (kind === "realtime") {
    return make("WebSocket /v1/realtime", realtimeSamples(model),
      "Keep API keys on a server. GET /v1/realtime/models lists each model's default session.");
  }
  const uses = list(raw.capabilities);
  const voice = list(raw.voices)[0];
  if (uses.includes("transcribe")) return upload("/v1/audio/transcriptions", {});
  if (uses.includes("voice_changer")) return upload("/v1/audio/voice-changer", voice ? { voice } : {}, "converted.mp3");
  if (uses.includes("voice_isolator")) return upload("/v1/audio/voice-isolator", {}, "isolated.mp3");
  if (uses.includes("stem_separation")) return upload("/v1/audio/stem-separation", {}, "stems.zip");
  if (uses.includes("audio_scene")) {
    return json("/v1/audio/generations", { model: id, prompt: "A cafe on a rainy afternoon, two people talking quietly" }, null,
      "The call returns a job_id. Poll GET /v1/audio/jobs/{job_id} until the status is completed.");
  }
  if (uses.includes("tts")) {
    const wav = /gemini-.*-tts/.test(id);
    const body = { model: id, input: "Hello from InferencePort AI." };
    if (voice) body.voice = voice;
    if (wav) body.response_format = "wav";
    return json("/v1/audio/speech", body, wav ? "speech.wav" : "speech.mp3");
  }
  if (uses.includes("music_sfx")) {
    const body = { model: id, prompt: "Warm ambient pads with soft rain" };
    if (id.startsWith("sonilo")) body.reference_video = "https://example.com/input.mp4";
    else if (!id.startsWith("lyria")) body.duration = 10;
    return json("/v1/audio/generations", body, "audio.mp3");
  }
  return null;
}

// ---------------------------------------------------------------- related

function related(model, models, limit = 5) {
  const price = (m) => ratesOf(m.raw, m.kind)[0]?.value ?? 0;
  const own = price(model);
  const use = (m) => list(m.raw.capabilities)[0] || "";
  const score = (m) => (m.publisher === model.publisher ? 0 : 1000)
    + Math.abs(Math.log((price(m) || 1e-9) / (own || 1e-9)));
  return models
    .filter((m) => m !== model && m.kind === model.kind && (model.kind !== "audio" || use(m) === use(model)))
    .sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

// ---------------------------------------------------------------- HTML

function shell({ title, description, url, body, alternate, ld }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${SITE}${url}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${SITE}${url}" />
  <meta property="og:image" content="${SITE}/icon.png" />
${alternate ? `  <link rel="alternate" type="text/markdown" href="${alternate}" />\n` : ""}  <link rel="icon" href="/img/favicon.ico" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/styles/shared.css" />
  <link rel="stylesheet" href="/styles/models.css" />
  <script src="/scripts/theme.js"></script>
  <script src="/components/ip-navbar.js"></script>
  <script src="/components/ip-footer.js"></script>
${ld ? `  <script type="application/ld+json">${jsonLd(ld)}</script>\n` : ""}  <link rel="stylesheet" href="/styles/material.css" />
</head>
<body class="material-site material-models">
  <ip-navbar active="marketplace"></ip-navbar>
  <main class="mp">
${body}
  </main>
  <ip-footer></ip-footer>
  <script src="/scripts/model-page.js"></script>
</body>
</html>
`;
}

const table = (head, rows, className = "mp-table") => `<div class="mp-scroll"><table class="${className}">
${head ? `<thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead>\n` : ""}<tbody>
${rows.join("\n")}
</tbody></table></div>`;

function pricingSection(model, date) {
  const rates = ratesOf(model.raw, model.kind);
  const example = costExample(model);
  const rows = rates.map((r) => `<tr><th scope="row">${esc(r.label)}</th><td>${esc(money(r.value))}</td><td>${esc(r.unit)}</td></tr>`);
  const tiers = model.raw.service_tier_pricing && typeof model.raw.service_tier_pricing === "object"
    ? Object.entries(model.raw.service_tier_pricing).filter(([tier]) => tier !== "standard" && /^[a-z0-9_-]+$/.test(tier))
    : [];
  const tierRows = tiers.map(([tier, snapshot]) => {
    const tierRates = ratesOf(snapshot || {}, model.kind);
    if (!tierRates.length) return "";
    return `<tr><th scope="row">${esc(titleCase(tier))}</th><td>${tierRates.map((r) => esc(`${r.label}: ${rateText(r)}`)).join("<br>")}</td></tr>`;
  }).filter(Boolean);
  return `<section aria-labelledby="pricing">
<h2 id="pricing">${esc(model.name)} pricing</h2>
${rows.length ? table(["What is billed", "Price (USD)", "Unit"], rows) : `<p>${esc(headline(model, rates))}</p>`}
${example ? `<p class="mp-example"><strong>Example:</strong> ${esc(example)}</p>` : ""}
${tierRows.length ? `<h3>Service tiers</h3>\n${table(["Tier", "Price"], tierRows)}` : ""}
<p class="mp-note">List prices as of ${esc(date)}. Account discounts and request options can change what you are charged.</p>
</section>`;
}

const LANGUAGES = [["curl", "cURL"], ["python", "Python"], ["javascript", "JavaScript"]];

function codeSection(model) {
  const start = quickstart(model);
  if (!start) return "";
  const blocks = LANGUAGES.filter(([key]) => start.samples[key]).map(([key, label]) =>
    `<div class="mp-code" data-language="${key}"><h3>${label}</h3><pre tabindex="0"><code>${esc(start.samples[key])}</code></pre></div>`);
  return `<section aria-labelledby="quickstart">
<h2 id="quickstart">Call ${esc(model.name)} from the API</h2>
<p><code>${esc(start.endpoint)}</code> with an API key from the <a href="/console">console</a>, set as <code>INFERENCEPORT_API_KEY</code>.</p>
${start.note ? `<p class="mp-note">${esc(start.note)}</p>` : ""}
<div class="mp-samples">
${blocks.join("\n")}
</div>
</section>`;
}

const domainLink = (p) => `<li><a href="${esc(p.website)}" rel="noopener noreferrer" target="_blank">${esc(p.name)}</a></li>`;

function modelPage(model, models, date) {
  const price = headline(model);
  const context = model.kind === "text" && positive(model.raw.context_length) ? ` ${compactTokens(model.raw.context_length)} context.` : "";
  const title = `${model.title} API pricing and quickstart | InferencePort AI`;
  const description = `${model.title} by ${model.publisherName} on InferencePort AI. ${price}.${context} API examples, limits and similar models.`;
  const others = related(model, models);
  const body = `<article class="mp-wrap">
<nav class="mp-crumbs" aria-label="Breadcrumb"><a href="/models/">Models</a> <span aria-hidden="true">/</span> <a href="/models/#${esc(model.kind)}">${esc(KIND_LABEL[model.kind])}</a> <span aria-hidden="true">/</span> <span aria-current="page">${esc(model.name)}</span></nav>
<header class="mp-head">
<p class="mp-kicker">${esc(model.publisherName)} · ${esc(KIND_NOUN[model.kind])} model</p>
<h1>${esc(model.name)}</h1>
<p class="mp-id"><code>${esc(model.id)}</code> <button type="button" class="mp-copy" data-copy="${esc(model.id)}" hidden>Copy ID</button></p>
${model.description ? `<p class="mp-lede">${esc(model.description)}</p>` : ""}
<p class="mp-price">${esc(price)}</p>
<p class="mp-actions"><a class="mp-button mp-button-primary" href="/console">Open console</a> <a class="mp-button" href="https://docs.inferenceport.ai" rel="noopener" target="_blank">API docs</a></p>
</header>
${pricingSection(model, date)}
<section aria-labelledby="details">
<h2 id="details">Details and limits</h2>
${table(null, facts(model).map(([label, value]) => `<tr><th scope="row">${esc(label)}</th><td>${esc(value)}</td></tr>`), "mp-table mp-facts")}
</section>
${model.providers.length ? `<section aria-labelledby="providers">
<h2 id="providers">Providers</h2>
<ul class="mp-providers">${model.providers.map(domainLink).join("")}</ul>
</section>` : ""}
${codeSection(model)}
${others.length ? `<section aria-labelledby="similar">
<h2 id="similar">Similar ${esc(model.kind === "3d" ? "3D" : KIND_NOUN[model.kind].toLowerCase())} models</h2>
${table(["Model", "Publisher", "Price"], others.map((m) => `<tr><th scope="row"><a href="${m.url}">${esc(m.name)}</a></th><td>${esc(m.publisherName)}</td><td>${esc(headline(m))}</td></tr>`))}
<p><a href="/models/">Browse every model</a></p>
</section>` : ""}
</article>`;
  return shell({
    title, description, url: model.url, alternate: `${model.url}.md`, body,
    ld: {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Models", item: `${SITE}/models/` },
        { "@type": "ListItem", position: 2, name: model.name, item: `${SITE}${model.url}` },
      ],
    },
  });
}

/* A plain-text twin for agents, linked from the page's <head>. */
function markdownPage(model, date) {
  const start = quickstart(model);
  const cell = (value) => String(value).replace(/\|/g, "\\|").replace(/[<>]/g, "");
  const lines = [
    `# ${cell(model.name)}`, "",
    model.description ? `${cell(model.description)}\n` : null,
    `Page: ${SITE}${model.url}`, "",
    `## Pricing (USD, as of ${date})`, "",
    ...ratesOf(model.raw, model.kind).map((r) => `- ${cell(r.label)}: ${rateText(r)}`),
    costExample(model) ? `\n${costExample(model)}` : null, "",
    "## Details", "",
    ...facts(model).map(([label, value]) => `- ${label}: ${cell(value)}`), "",
  ];
  if (start) {
    const [language, sample] = start.samples.curl ? ["sh", start.samples.curl] : ["python", start.samples.python];
    lines.push("## Quickstart", "", `Endpoint: \`${start.endpoint}\``, start.note ? `\n${start.note}` : null, "", `\`\`\`${language}`, sample, "```", "");
  }
  return lines.filter((line) => line !== null).join("\n");
}

function indexPage(models) {
  const sections = KINDS.map(([kind, label]) => {
    const group = models.filter((m) => m.kind === kind)
      .sort((a, b) => (a.raw.featured_rank ?? 1e9) - (b.raw.featured_rank ?? 1e9) || a.name.localeCompare(b.name));
    if (!group.length) return "";
    return `<section aria-labelledby="${kind}" data-model-group>
<h2 id="${kind}">${KIND_NOUN[kind]} models <span class="mp-count">${group.length}</span></h2>
${table(["Model", "Publisher", "Price"], group.map((m) => `<tr data-search="${esc(`${m.name} ${m.id} ${m.publisherName}`.toLowerCase())}"><th scope="row"><a href="${m.url}">${esc(m.name)}</a></th><td>${esc(m.publisherName)}</td><td>${esc(headline(m))}</td></tr>`))}
</section>`;
  }).filter(Boolean);
  const body = `<div class="mp-wrap">
<header class="mp-head">
<h1>AI model API pricing</h1>
<p class="mp-lede">All ${models.length} models on the InferencePort AI API, with prices, limits and code for each one. To filter and compare them interactively, use the <a href="/marketplace.html">marketplace</a>.</p>
<nav class="mp-jump" aria-label="Model types">${KINDS.filter(([kind]) => models.some((m) => m.kind === kind)).map(([kind, label]) => `<a href="#${kind}">${label}</a>`).join("")}</nav>
<p><label class="mp-search" hidden>Search models <input type="search" id="mp-search" autocomplete="off" placeholder="Name, ID or publisher" /></label></p>
<p id="mp-search-status" class="mp-note" role="status"></p>
</header>
${sections.join("\n")}
</div>`;
  return shell({
    title: "AI model API pricing: every model | InferencePort AI",
    description: `Prices, limits and API examples for ${models.length} text, image, video, audio, 3D, embedding, decision and realtime models on InferencePort AI.`,
    url: "/models/",
    body,
  });
}

function sitemap(models) {
  const urls = ["/models/", ...models.map((m) => m.url)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${SITE}${esc(url)}</loc></url>`).join("\n")}
</urlset>
`;
}

// ---------------------------------------------------------------- build

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

async function loadCatalog(env = process.env) {
  if (env.MODELS_CATALOG_FILE) return JSON.parse(fs.readFileSync(env.MODELS_CATALOG_FILE, "utf8")).data;
  const url = env.MODELS_CATALOG_URL || DEFAULT_CATALOG;
  let failure;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()).data;
    } catch (error) {
      failure = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
    }
  }
  throw new Error(`Could not read the model catalog at ${url}: ${failure.message}`);
}

function generate(catalog, outDir, { minCount = 100, date = new Date().toISOString().slice(0, 10) } = {}) {
  if (!Array.isArray(catalog)) throw new Error("The model catalog response has no data array");
  const models = prepare(catalog);
  // A short catalog means something is wrong upstream. Failing keeps the last
  // good deployment live instead of removing pages search engines know.
  if (models.length < minCount) {
    throw new Error(`Only ${models.length} models in the catalog, expected at least ${minCount}. Set MODELS_MIN_COUNT to change this.`);
  }
  const dir = path.join(outDir, "models");
  fs.rmSync(dir, { recursive: true, force: true });
  for (const model of models) {
    const base = path.join(outDir, ...model.url.split("/").filter(Boolean));
    write(path.join(base, "index.html"), modelPage(model, models, date));
    write(`${base}.md`, markdownPage(model, date));
  }
  write(path.join(dir, "index.html"), indexPage(models));
  write(path.join(dir, "index.json"), JSON.stringify(Object.fromEntries(models.map((m) => [m.id, m.url]))));
  write(path.join(outDir, "sitemap-models.xml"), sitemap(models));
  return models.length;
}

async function main() {
  if (process.env.SKIP_MODEL_PAGES === "1") {
    console.log("SKIP_MODEL_PAGES=1: no model pages written.");
    return;
  }
  const outDir = path.resolve(process.argv[2] || "dist");
  const minCount = process.env.MODELS_MIN_COUNT ? Number(process.env.MODELS_MIN_COUNT) : 100;
  const written = generate(await loadCatalog(), outDir, { minCount });
  console.log(`Wrote ${written} model pages to ${path.join(outDir, "models")}`);
}

module.exports = { generate, loadCatalog, prepare, ratesOf, headline, costExample, quickstart, money };

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
