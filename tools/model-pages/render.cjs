/*
 * HTML for the pages under /models/. Everything drawn here comes from the public catalog:
 * prices, limits and capabilities. Charts compare catalog values only.
 */
"use strict";

const SITE = "https://inferenceport.ai";

/* Line icons on a 24 by 24 grid. */
const ICONS = {
  text: "M5 6h14M12 6v13M9 19h6",
  image: "M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M9 9.5h.01",
  video: "M4 5h16v14H4zM10 9l5 3-5 3z",
  audio: "M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4",
  "3d": "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  embedding: "M6 6h.01M18 7h.01M12 12h.01M7 18h.01M18 17h.01M8 7l3 4M16 8l-3 3M11 13l-3 4M13 13l4 3",
  decision: "M12 4v6M12 10l-6 4v5M12 10l6 4v5M4 17l2 2 2-2M16 17l2 2 2-2",
  realtime: "M3 12h4l3-7 4 14 3-7h4",
  tools: "M14 6a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2zM14 6l3-3a4 4 0 0 1 4 4l-2 4",
  vision: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  braces: "M9 4c-3 0-2 4-3 6l-2 2 2 2c1 2 0 6 3 6M15 4c3 0 2 4 3 6l2 2-2 2c-1 2 0 6-3 6",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  stream: "M13 3L5 14h6l-1 7 8-11h-6z",
  spark: "M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3",
  price: "M12 3v18M16.5 7.5C15.5 6 14 5.5 12 5.5c-2.5 0-4 1.2-4 3s1.5 2.6 4 3.2 4.5 1.5 4.5 3.5-2 3.3-4.5 3.3c-2.2 0-4-.8-5-2.5",
  chart: "M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-7",
  features: "M5 12l4 4 10-10",
  server: "M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01",
  code: "M9 8l-5 4 5 4M15 8l5 4-5 4",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2",
  context: "M4 5h16M4 9.5h16M4 14h16M4 18.5h9",
  out: "M7 17L17 7M8 7h9v9",
  arrow: "M5 12h14M13 6l6 6-6 6",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
};

const FEATURES = {
  tools: ["Tool calling", "tools"], function_calling: ["Function calling", "tools"], vision: ["Vision", "vision"],
  json_mode: ["JSON mode", "braces"], structured_outputs: ["Structured outputs", "list"], streaming: ["Streaming", "stream"],
  reasoning: ["Reasoning", "spark"], svg: ["SVG output", "image"], gif: ["GIF output", "video"],
  transcription: ["Transcription", "text"], tts: ["Text to speech", "audio"], tts_timestamps: ["Word timestamps", "clock"],
  music_sfx: ["Music and sound effects", "audio"], transcribe: ["Transcription", "text"], voice_changer: ["Voice changer", "audio"],
  voice_isolator: ["Noise removal", "audio"], stem_separation: ["Stem separation", "list"], audio_scene: ["Audio scenes", "audio"],
  audio_dubbing: ["Dubbing", "video"], audio_separation: ["Track separation", "list"],
  choice: ["Choice questions", "list"], noul: ["Yes or no scoring", "features"], score: ["Ratings", "chart"],
};

module.exports = function createRenderer(lib) {
  const { esc, jsonLd, list, num, positive, money, count, compactTokens, titleCase, words, ratesOf, componentsOf, headline, rateText, costExample, clipSeconds, facts, quickstart, KINDS, KIND_NOUN } = lib;

  const icon = (name, className = "mp-icon") =>
    `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.spark}"/></svg>`;

  /* "text", "image" and so on inside a sentence; "3D" keeps its capital. */
  const nounOf = (model) => (model.kind === "3d" ? "3D" : KIND_NOUN[model.kind].toLowerCase());

  // ------------------------------------------------------------ images

  /* The same cover art the marketplace cards use. */
  const artUrl = (model) => `https://huggingface.co/buckets/inferenceport-ai/model-info/resolve/compressed/${encodeURIComponent(model.id.toLowerCase().replace(/\//g, "_"))}.webp?download=true`;

  function logoUrl(domain) {
    if (domain === "inferenceport.ai") return "https://dpixehhdbtzsbckfektd.supabase.co/storage/v1/object/public/general/inferenceport-ai-logo.png";
    return `https://cdn.brandfetch.io/${encodeURIComponent(domain)}?c=1idhv9JFxNDhJr50XTx`;
  }

  /* A letter sits under every remote image, so a missing one still looks intended. */
  function logo(domain, name, className = "mp-logo") {
    const clean = String(domain || "").replace(/^www\./, "");
    // A code host's logo says nothing about who made the model.
    const img = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean) && !/^(github\.com|huggingface\.co)$/i.test(clean)
      ? `<img src="${esc(logoUrl(clean))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-remote data-logo>` : "";
    return `<span class="${className}" aria-hidden="true"><b>${esc(Array.from(name)[0].toUpperCase())}</b>${img}</span>`;
  }

  /* Not every model has cover art, so the publisher's logo sits underneath. */
  const art = (model, className, eager = false) =>
    `<span class="${className}">${logo(model.raw.publisher_url, model.publisherName, "mp-logo mp-art-logo")}<img src="${esc(artUrl(model))}" alt="${eager ? `${esc(model.name)} cover art` : ""}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" data-remote></span>`;

  // ------------------------------------------------------------ comparisons

  /* The one rate that lets models of a kind be compared with each other. */
  function primary(model) {
    const rates = ratesOf(model.raw, model.kind);
    const by = (label) => rates.find((r) => r.label === label);
    let rate = rates[0];
    if (model.kind === "text") rate = by("Output") || rate;
    if (model.kind === "image") rate = by("Image") || by("Image output") || rate;
    if (model.kind === "realtime") rate = by("Streamed audio") || by("Audio output") || rate;
    if (model.kind === "3d" && rates.length) rate = rates.reduce((a, b) => (b.value < a.value ? b : a));
    if (!rate) return null;
    const label = model.kind === "3d" ? "3D model" : rate.label;
    return { value: rate.value, unit: rate.unit, label, key: `${model.kind}|${label}|${rate.unit}` };
  }

  const cache = new WeakMap();
  function groups(models) {
    if (!cache.has(models)) {
      const map = new Map();
      for (const m of models) {
        const rate = primary(m);
        if (!rate) continue;
        if (!map.has(rate.key)) map.set(rate.key, []);
        map.get(rate.key).push({ model: m, value: rate.value });
      }
      cache.set(models, map);
    }
    return cache.get(models);
  }
  const peersOf = (model, models) => {
    const rate = primary(model);
    return rate ? groups(models).get(rate.key) || [] : [];
  };

  function standing(value, values) {
    if (values.length < 5) return "";
    const higher = values.filter((v) => v > value).length;
    const lower = values.filter((v) => v < value).length;
    return higher >= lower
      ? `Cheaper than ${Math.round((higher / values.length) * 100)}% of ${values.length}`
      : `Costs more than ${Math.round((lower / values.length) * 100)}% of ${values.length}`;
  }

  /* Position of a value between the smallest and largest, on a log scale. */
  function logPosition(value, min, max) {
    if (!(max > min)) return 50;
    return ((Math.log(value) - Math.log(min)) / (Math.log(max) - Math.log(min))) * 100;
  }

  function spread(value, values) {
    if (values.length < 5) return "";
    const min = Math.min(...values);
    const max = Math.max(...values);
    return `<div class="mp-spread" aria-hidden="true"><div class="mp-spread-line"><em style="left:${logPosition(value, min, max).toFixed(1)}%"></em></div><span>${esc(money(min))}</span><span>${esc(money(max))}</span></div>`;
  }

  // ------------------------------------------------------------ overview

  const MODALITY_NAMES = { text: "Text", image: "Image", video: "Video", audio: "Audio", "3d": "3D", file: "File", embedding: "Embedding", decision: "Decision" };
  const modalities = (values) => values.map((v) => `<span class="mp-mod">${icon(ICONS[v] ? v : "file")}${esc(MODALITY_NAMES[v] || v)}</span>`).join("");

  const row = (label, value, extra = "") => `<div class="mp-fact"><dt>${esc(label)}</dt><dd>${value}</dd>${extra}</div>`;

  /* What the model takes, gives and holds, and who hosts it: one fact per row. */
  function overview(model, models) {
    const raw = model.raw;
    const rows = [];
    const input = list(raw.input_modalities);
    const output = list(raw.output_modalities);
    if (input.length) rows.push(row("Input", modalities(input)));
    if (output.length) rows.push(row("Output", modalities(output)));
    if (positive(raw.context_length)) {
      const all = models.filter((m) => m.kind === model.kind && positive(m.raw.context_length)).map((m) => Number(m.raw.context_length));
      const share = all.length >= 5 ? Math.round((all.filter((v) => v < Number(raw.context_length)).length / all.length) * 100) : null;
      rows.push(row("Context window", `${esc(compactTokens(Number(raw.context_length)))} tokens`,
        share === null ? "" : `<div class="mp-fact-note"><div class="mp-meter" aria-hidden="true"><i style="width:${share}%"></i></div><small>Larger than ${share}% of ${esc(nounOf(model))} models</small></div>`));
    }
    if (model.kind === "text" && positive(raw.max_output_length)) rows.push(row("Max output", `${esc(compactTokens(Number(raw.max_output_length)))} tokens`));
    if (model.kind === "video" && positive(raw.max_duration_seconds)) rows.push(row("Longest clip", `${esc(raw.max_duration_seconds)} seconds`));
    if (model.kind === "video" && raw.resolution) rows.push(row("Resolution", esc(raw.resolution)));
    if (model.kind === "embedding" && positive(raw.dimensions)) rows.push(row("Dimensions", `${esc(count(raw.dimensions))} per vector`));
    if (list(raw.voices).length) rows.push(row("Built-in voices", esc(list(raw.voices).length)));
    if (model.providers.length) {
      rows.push(row(model.providers.length === 1 ? "Provider" : "Providers", model.providers.map((p) =>
        `<a class="mp-provider" href="${esc(p.website)}" rel="noopener noreferrer" target="_blank">${logo(p.domain, p.name)}${esc(p.name)}</a>`).join("")));
    }
    if (model.dataPolicy) {
      const { tone, label, note, paths } = model.dataPolicy;
      const shield = `<svg class="data-policy-shield" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths.map((p) =>
        `<path d="${p.d}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`).join("")}</svg>`;
      rows.push(row("Data handling", `<span class="mp-policy is-${tone}">${shield}<span>${esc(label)}</span></span>`,
        `<div class="mp-fact-note"><small>${esc(note)}</small></div>`));
    }
    return rows.length ? `<dl class="mp-facts">${rows.join("")}</dl>` : "";
  }

  // ------------------------------------------------------------ pricing


  /* The unit every charge shares, so it can be said once. */
  function sharedUnit(rates) {
    return rates.length && rates.every((r) => r.unit === rates[0].unit) ? rates[0].unit : "";
  }

  /* The base rate and each add-on on their own, with the parameter that picks it. */
  function componentRows(parts) {
    // "Default" only means something where there is a choice.
    const row = (option, addon, choice) => `<li${option.standard ? ' class="is-default"' : ""}>
<p><b>${esc(option.label)}</b>${option.standard && choice ? " <em>Default</em>" : ""}${option.params.length ? `<code>${esc(option.params.join(", "))}</code>` : ""}</p>
<strong>${addon ? "+" : ""}${esc(money(option.price))}</strong>
</li>`;
    const groups = parts.groups.map((group) => `<div class="mp-part${group.addon ? " is-addon" : ""}">
<h3>${esc(group.label)} <span>${group.addon ? "Add-on" : "Base rate"}</span></h3>
<ul>${group.options.map((option) => row(option, group.addon, group.options.length > 1)).join("")}</ul>
</div>`).join("");
    return `<p class="mp-parts-sum">A job costs one choice from each group. With nothing set, it costs <b>${esc(money(parts.standard))}</b>.</p>
<div class="mp-parts">${groups}</div>`;
  }

  function priceRows(model, models) {
    const parts = model.kind === "3d" ? componentsOf(model.raw) : null;
    if (parts) return componentRows(parts);
    const rates = ratesOf(model.raw, model.kind);
    if (!rates.length) return `<p class="mp-big-free">${esc(headline(model, rates))}</p>`;
    const shared = sharedUnit(rates);
    return `<ul class="mp-prices">${rates.map((rate) => {
      // Compare like with like: same kind of model, same charge, same unit.
      const values = [];
      for (const m of models) {
        if (m.kind !== model.kind) continue;
        const other = ratesOf(m.raw, m.kind).find((r) => r.label === rate.label && r.unit === rate.unit);
        if (other) values.push(other.value);
      }
      const note = standing(rate.value, values);
      return `<li>
<div class="mp-price-head"><h3>${esc(rate.label)}</h3><p><strong>${esc(money(rate.value))}</strong>${shared ? "" : ` <span>${esc(rate.unit)}</span>`}</p></div>
${spread(rate.value, values)}${note ? `<small${/^Cheaper than ([5-9]\d|100)%/.test(note) ? ' class="is-good"' : ""}>${esc(note)} ${esc(nounOf(model))} models</small>` : ""}
</li>`;
    }).join("")}</ul>`;
  }

  /* Sliders whose total is the sum of coefficient × the named inputs. */
  function calculatorSpec(model) {
    const rates = ratesOf(model.raw, model.kind);
    const find = (label) => rates.find((r) => r.label === label)?.value;
    const unit = (name) => rates.find((r) => r.unit === name)?.value;
    const slider = (key, label, min, max, value) => ({ key, label, min, max, value });
    const one = (input, coefficient) => ({ inputs: [input], terms: [[coefficient, input.key]] });
    const { kind, raw } = model;
    if (kind === "text" && find("Input") && find("Output")) {
      return {
        inputs: [slider("r", "Requests", 100, 10000000, 1000), slider("i", "Input tokens each", 100, 200000, 2000), slider("o", "Output tokens each", 50, 64000, 500)],
        terms: [[find("Input") / 1e6, "r", "i"], [find("Output") / 1e6, "r", "o"]],
      };
    }
    if ((kind === "embedding" || kind === "decision") && find("Input")) {
      const noun = kind === "embedding" ? "Passages" : "Decisions";
      return { inputs: [slider("r", noun, 1000, 100000000, kind === "embedding" ? 10000 : 100000), slider("i", "Input tokens each", 20, 8000, kind === "embedding" ? 500 : 200)], terms: [[find("Input") / 1e6, "r", "i"]] };
    }
    if (kind === "image" && find("Image")) return one(slider("n", "Images", 1, 100000, 100), find("Image"));
    if (kind === "video" && find("Video")) {
      const seconds = clipSeconds(raw);
      const max = positive(raw.max_duration_seconds) ?? Math.max(seconds, 10);
      return { inputs: [slider("n", "Clips", 1, 10000, 100), slider("s", "Seconds each", positive(raw.min_duration_seconds) ?? 1, max, seconds)], terms: [[find("Video"), "n", "s"]] };
    }
    const parts = kind === "3d" ? componentsOf(raw) : null;
    if (parts) {
      // Groups with one option are a fixed part of every job, not a choice.
      const choices = parts.groups.map((group, i) => ({
        key: `c${i}`, label: group.label, value: group.options.find((o) => o.standard).price,
        options: group.options.map((o) => ({ label: o.label, price: o.price, standard: o.standard })),
      }));
      return { inputs: [slider("n", "Models", 1, 10000, 10)], choices, terms: choices.map((c) => [1, "n", c.key]) };
    }
    if (kind === "3d" && rates.length) return one(slider("n", rates.length > 1 ? `Models (${rates[0].label.toLowerCase()})` : "Models", 1, 10000, 10), rates[0].value);
    if (kind === "audio" || kind === "realtime") {
      if (unit("per 1,000 characters")) return one(slider("c", "Characters", 1000, 100000000, 100000), unit("per 1,000 characters") / 1000);
      if (unit("per 1M bytes")) return one(slider("m", "Megabytes of text", 1, 10000, 10), unit("per 1M bytes"));
      if (unit("per hour")) return one(slider("h", "Hours of audio", 1, 100000, 100), unit("per hour"));
      if (find("Audio out")) return one(slider("s", "Seconds of audio", 10, 100000, 60), find("Audio out"));
      if (find("Video scored")) return one(slider("s", "Seconds of video", 1, 100000, 30), find("Video scored"));
      if (find("Request")) return one(slider("n", "Requests", 1, 100000, 100), find("Request"));
    }
    return null;
  }

  function calculator(model) {
    const spec = calculatorSpec(model);
    const example = costExample(model);
    if (!spec) return example ? `<p class="mp-example">${esc(example)}</p>` : "";
    const values = [...spec.inputs, ...(spec.choices || [])];
    const total = spec.terms.reduce((sum, [coefficient, ...keys]) => sum + keys.reduce((product, key) => product * values.find((i) => i.key === key).value, coefficient), 0);
    return `<div class="mp-calc" data-calc="${esc(JSON.stringify(spec))}">
<div class="mp-calc-total"><span>Estimated cost</span><output aria-live="polite">${esc(money(total))}</output></div>
<div class="mp-calc-inputs" hidden></div>
${example ? `<p class="mp-example mp-calc-static">${esc(example)}</p>` : ""}
</div>`;
  }

  /* The standard price is already shown large, so only the other tiers are listed. */
  function tiers(model) {
    const pricing = model.raw.service_tier_pricing;
    if (!pricing || typeof pricing !== "object") return "";
    const all = Object.entries(pricing)
      .filter(([tier]) => /^[a-z0-9_-]+$/.test(tier))
      .map(([tier, snapshot]) => ({ tier, rates: ratesOf(snapshot || {}, model.kind) }))
      .filter((t) => t.rates.length);
    if (all.length < 2) return "";
    const shown = ratesOf(model.raw, model.kind);
    const same = (a, b) => a.length === b.length && a.every((r, i) => r.label === b[i].label && r.unit === b[i].unit && r.value === b[i].value);
    // Should the standard tier ever differ from the large price, it is listed too.
    const others = all.filter((t) => !(t.tier === "standard" && same(t.rates, shown)));
    if (!others.length) return "";
    const unit = sharedUnit(all.flatMap((t) => t.rates));
    const items = others.map(({ tier, rates }) => {
      // A badge only where every charge moves by the same share.
      const changes = new Set(rates.map((rate) => {
        const base = shown.find((r) => r.label === rate.label && r.unit === rate.unit);
        return base?.value ? Math.round((rate.value / base.value - 1) * 100) : null;
      }));
      const change = changes.size === 1 ? [...changes][0] : null;
      const badge = change ? `<em>${change > 0 ? "+" : "−"}${Math.abs(change)}%</em>` : "";
      return `<li class="mp-tier${change < 0 ? " is-cheaper" : ""}">
<p><b>${esc(titleCase(tier))}</b>${badge}</p>
<dl>${rates.map((rate) => `<div><dt>${esc(rate.label)}</dt><dd>${esc(money(rate.value))}${unit ? "" : ` <small>${esc(rate.unit)}</small>`}</dd></div>`).join("")}</dl>
</li>`;
    }).join("");
    return `<div class="mp-block"><h3>Other service tiers</h3><ul class="mp-tiers">${items}</ul></div>`;
  }

  // ------------------------------------------------------------ charts

  /* Text models on context size against output price, both on log scales. */
  function scatter(model, models) {
    const points = models.filter((m) => m.kind === "text" && positive(m.raw.context_length) && primary(m)?.label === "Output")
      .map((m) => ({ m, x: Number(m.raw.context_length), y: primary(m).value }));
    if (model.kind !== "text" || points.length < 10 || !points.some((p) => p.m === model)) return "";
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    // A few tiny-context models would squash everyone else, so they share the left edge.
    const floor = 16384;
    const pinned = Math.min(...xs) < floor;
    const [minX, maxX, minY, maxY] = [Math.max(Math.min(...xs) * 0.9, floor), Math.max(...xs) * 1.15, Math.min(...ys) * 0.85, Math.max(...ys) * 1.2];
    const px = (x) => +logPosition(Math.max(x, minX), minX, maxX).toFixed(2);
    const py = (y) => +(100 - logPosition(y, minY, maxY)).toFixed(2);
    const xTicks = (pinned ? '<span class="mp-xtick" style="left:0%">≤16K</span>' : "") + [32768, 131072, 262144, 524288, 1048576].filter((t) => t > minX && t < maxX)
      .map((t) => `<span class="mp-xtick" style="left:${px(t)}%">${t >= 1048576 ? `${t / 1048576}M` : `${t / 1024}K`}</span>`).join("");
    const yTicks = [0.01, 0.1, 1, 10, 100].filter((t) => t > minY && t < maxY)
      .map((t) => `<span class="mp-ytick" style="top:${py(t)}%">$${t}</span>`).join("");
    const dot = ({ m, x, y }) => {
      const self = m === model;
      const kin = !self && m.publisher === model.publisher;
      const tip = `${m.name} · ${money(y)} · ${compactTokens(x)}`;
      // Its own label stays short so it fits a phone; the legend already names it.
      const label = self ? `${money(y)} · ${compactTokens(x)}` : tip;
      return `<a class="mp-dot${self ? " is-self" : kin ? " is-kin" : ""}${px(x) > 60 ? " tip-left" : ""}" href="${m.url}" style="left:${px(x)}%;top:${py(y)}%" data-tip="${esc(label)}" tabindex="${self ? 0 : -1}"><span class="mp-sr">${esc(tip)}</span></a>`;
    };
    // This model is drawn last, so nothing covers it.
    const ordered = [...points].sort((a, b) => (a.m === model) - (b.m === model) || (a.m.publisher === model.publisher) - (b.m.publisher === model.publisher));
    return `<figure class="mp-chart">
<figcaption><h3>Price against context</h3><p class="mp-legend"><span class="is-self">${esc(model.name)}</span><span class="is-kin">Other ${esc(model.publisherName)} models</span><span>All text models</span></p></figcaption>
<p class="mp-axis-title">Output price per 1M tokens</p>
<div class="mp-plot">${yTicks}${xTicks}${ordered.map(dot).join("")}</div>
<p class="mp-axis-title mp-axis-x">Context window</p>
</figure>`;
  }

  function related(model, models, limit) {
    const own = primary(model)?.value || 1e-9;
    const score = (entry) => (entry.model.publisher === model.publisher ? 0 : 1000) + Math.abs(Math.log((entry.value || 1e-9) / own));
    return peersOf(model, models).filter((e) => e.model !== model)
      .sort((a, b) => score(a) - score(b) || a.model.id.localeCompare(b.model.id))
      .slice(0, limit);
  }

  function bars(model, models) {
    const self = primary(model);
    if (!self) return "";
    const rows = [{ model, value: self.value }, ...related(model, models, 6)].sort((a, b) => a.value - b.value || a.model.name.localeCompare(b.model.name));
    if (rows.length < 2) return "";
    const max = Math.max(...rows.map((r) => r.value));
    // Text bills two ways, so show input beside output.
    const input = (m) => (m.kind === "text" ? ratesOf(m.raw, m.kind).find((r) => r.label === "Input")?.value : null);
    const inputMax = Math.max(max, ...rows.map((r) => input(r.model) || 0));
    const two = model.kind === "text";
    const bar = (value, className) => `<span class="mp-bar ${className}"><i style="width:${Math.max(1.5, (value / (two ? inputMax : max)) * 100).toFixed(1)}%"></i><b>${esc(money(value))}</b></span>`;
    return `<figure class="mp-chart">
<figcaption><h3>Price next to similar models</h3><p class="mp-legend">${two ? '<span class="is-input">Input</span><span class="is-output">Output</span>' : ""}<span class="mp-unit">${esc(two ? self.unit : `${self.label}, ${self.unit}`)}</span></p></figcaption>
<ul class="mp-bars">${rows.map((row) => `<li class="${row.model === model ? "is-self" : ""}">
<a href="${row.model.url}"${row.model === model ? ' aria-current="page"' : ""}>${logo(row.model.raw.publisher_url, row.model.publisherName)}<span>${esc(row.model.name)}</span></a>
<div>${two && input(row.model) ? bar(input(row.model), "is-input") : ""}${bar(row.value, "is-output")}</div></li>`).join("")}</ul>
</figure>`;
  }

  // ------------------------------------------------------------ features

  const chips = (values) => `<ul class="mp-chips">${values.map((v) => `<li>${esc(v)}</li>`).join("")}</ul>`;

  function group(title, content) {
    return content ? `<div class="mp-group"><h3>${esc(title)}</h3>${content}</div>` : "";
  }

  function features(model) {
    const raw = model.raw;
    const out = [];
    const supported = [...new Set([...list(raw.supported_features), ...list(raw.capabilities), ...list(raw.supported_question_types)])];
    const seenNames = new Set();
    // Say each thing once: image input is under Specs, and both tool keys mean the same.
    const repeated = new Set([
      ...(supported.includes("tools") ? ["function_calling"] : []),
      ...(list(raw.input_modalities).includes("image") ? ["vision"] : []),
    ]);
    const cards = supported.map((key) => {
      const [name, glyph] = FEATURES[key] || [titleCase(String(key)), "spark"];
      if (seenNames.has(name) || repeated.has(key)) return "";
      seenNames.add(name);
      return `<li>${icon(glyph)}<span>${esc(name)}</span></li>`;
    }).join("");
    if (cards) out.push(`<ul class="mp-features">${cards}</ul>`);

    const ratios = list(raw.supported_ratios).map(String).filter((r) => /^\d{1,2}:\d{1,2}$/.test(r));
    if (ratios.length) {
      out.push(group("Aspect ratios", `<ul class="mp-ratios">${ratios.map((ratio) => {
        const [w, h] = ratio.split(":").map(Number);
        const scale = 52 / Math.max(w, h);
        return `<li><i style="width:${Math.round(w * scale)}px;height:${Math.round(h * scale)}px" aria-hidden="true"></i>${esc(ratio)}</li>`;
      }).join("")}</ul>`));
    }
    if (model.kind === "video" && positive(raw.max_duration_seconds)) {
      const max = Number(raw.max_duration_seconds);
      const min = positive(raw.min_duration_seconds) ?? 1;
      const scale = Math.max(max, 30);
      out.push(group("Clip length", `<div class="mp-range" aria-hidden="true"><i style="left:${(min / scale) * 100}%;width:${(Math.max(max - min, 0.5) / scale) * 100}%"></i></div><p class="mp-caption">${esc(min)} to ${esc(max)} seconds</p>`));
    }
    if (list(raw.supported_dimensions).length) out.push(group("Vector sizes", chips(list(raw.supported_dimensions).map((d) => count(d)))));
    if (list(raw.supported_modes).length) out.push(group("Modes", chips(list(raw.supported_modes).map(words))));
    const formats = list(raw.output_formats).length ? list(raw.output_formats) : list(raw.response_formats);
    if (formats.length) out.push(group("Output formats", chips(formats.map((f) => String(f).toUpperCase()))));
    const parameters = list(raw.supported_sampling_parameters).length ? list(raw.supported_sampling_parameters) : list(raw.supported_parameters);
    if (parameters.length) out.push(group("Parameters", `<ul class="mp-chips mp-chips-code">${parameters.map((p) => `<li><code>${esc(p)}</code></li>`).join("")}</ul>`));
    const voices = list(raw.voices);
    if (voices.length) out.push(group("Voices", voices.length > 14
      ? `${chips(voices.slice(0, 12))}<details class="mp-more"><summary>All ${voices.length} voices</summary>${chips(voices.slice(12))}</details>`
      : chips(voices)));
    return out.join("");
  }

  // ------------------------------------------------------------ cards and code

  function cardPrice(model) {
    const rates = ratesOf(model.raw, model.kind);
    const find = (label) => rates.find((r) => r.label === label);
    if (model.kind === "text" && find("Input") && find("Output")) return `${money(find("Input").value)} in · ${money(find("Output").value)} out / 1M`;
    return headline(model, rates);
  }

  function card(model, attributes = "") {
    const context = model.kind === "text" && positive(model.raw.context_length) ? `<span>${esc(compactTokens(Number(model.raw.context_length)))} context</span>` : "";
    return `<li class="mp-card"${attributes}><a href="${model.url}">
${art(model, "mp-card-art")}
<span class="mp-card-body"><span class="mp-card-title">${logo(model.raw.publisher_url, model.publisherName)}<b>${esc(model.name)}</b></span>
<span class="mp-card-price">${esc(cardPrice(model))}</span>
<span class="mp-card-meta"><span>${esc(model.publisherName)}</span>${context}</span></span></a></li>`;
  }

  const LANGUAGES = [["curl", "cURL"], ["python", "Python"], ["javascript", "JavaScript"]];

  function codeSection(model) {
    const start = quickstart(model);
    if (!start) return "";
    const blocks = LANGUAGES.filter(([key]) => start.samples[key]).map(([key, label]) =>
      `<div class="mp-code" data-language="${key}"><h3>${label}</h3><pre tabindex="0"><code>${esc(start.samples[key])}</code></pre></div>`);
    return `<p class="mp-endpoint"><code>${esc(start.endpoint)}</code><a href="/console">Open the console ${icon("out")}</a></p>
${start.note ? `<p class="mp-caption">${esc(start.note)}</p>` : ""}
<div class="mp-samples">
${blocks.join("\n")}
</div>`;
  }

  // ------------------------------------------------------------ pages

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

  function modelPage(model, models, date) {
    const price = headline(model);
    const context = model.kind === "text" && positive(model.raw.context_length) ? ` ${compactTokens(Number(model.raw.context_length))} context.` : "";
    const title = `${model.title} API pricing and quickstart | InferencePort AI`;
    const description = `${model.title} by ${model.publisherName} on InferencePort AI. ${price}.${context} Live list price, comparison chart and API code.`;
    const weights = /^[\w.-]+\/[\w.-]+$/.test(model.raw.hugging_face_id || "") ? model.raw.hugging_face_id : "";

    const charts = scatter(model, models) + bars(model, models);
    const compare = charts ? `<div class="mp-charts">${charts}</div>` : "";
    const capability = features(model);

    const kin = models.filter((m) => m !== model && m.publisher === model.publisher && m.kind === model.kind)
      .sort((a, b) => (a.raw.featured_rank ?? 1e9) - (b.raw.featured_rank ?? 1e9) || a.name.localeCompare(b.name));
    const more = kin.length >= 2
      ? { title: `More from ${model.publisherName}`, items: kin.slice(0, 4) }
      : { title: `More ${nounOf(model)} models`, items: related(model, models, 4).map((e) => e.model) };

    // Each entry is one section of the page. Only those with a tab label appear in the menu.
    const unit = sharedUnit(ratesOf(model.raw, model.kind));
    const sections = [
      { id: "pricing", tab: "Pricing", glyph: "price", title: "Pricing", aside: unit,
        content: `${priceRows(model, models)}${tiers(model)}
<p class="mp-caption">List prices in USD, ${esc(date)}. Account discounts can lower what you pay.</p>` },
      { id: "calculator", glyph: "chart", title: calculatorSpec(model) ? "Cost calculator" : "Cost example", content: calculator(model) },
      { id: "overview", tab: "Specs", glyph: "list", title: "Specs", content: overview(model, models) },
      { id: "compare", tab: "Compare", glyph: "chart", title: "Compare", content: compare },
      { id: "features", tab: "Features", glyph: "features", title: "Features", content: capability },
      { id: "code", tab: "API", glyph: "code", title: "API", content: codeSection(model) },
    ].filter((section) => section.content);

    // Full-width bands, shaded alternately. Price and calculator share the first.
    const section = (x) => `<section id="${x.id}" class="mp-topic" aria-labelledby="${x.id}-title">
<header class="mp-topic-head"><h2 id="${x.id}-title">${x.tab ? `<span class="mp-sr">${esc(model.name)} </span>` : ""}${esc(x.title)}</h2>${x.aside ? `<span>${esc(x.aside)}</span>` : ""}</header>
${x.content}
</section>`;
    const bands = [["pricing", "calculator"], ["overview"], ["compare"], ["features"], ["code"]]
      .map((ids) => sections.filter((x) => ids.includes(x.id))).filter((found) => found.length);
    const shade = (index) => (index % 2 ? "" : " is-alt");

    const body = `<article class="mp-model">
<div class="mp-band mp-band-hero"><div class="mp-in">
<nav class="mp-crumbs" aria-label="Breadcrumb"><a href="/marketplace.html">Models</a> <span aria-hidden="true">/</span> <a href="/marketplace.html?modality=${esc(model.kind)}">${esc(KIND_NOUN[model.kind])}</a></nav>
<header class="mp-hero">
<div class="mp-hero-copy">
<p class="mp-publisher">${logo(model.raw.publisher_url, model.publisherName, "mp-logo mp-logo-lg")}<span>${esc(model.publisherName)}</span></p>
<h1>${esc(model.name)}</h1>
<p class="mp-idrow"><button type="button" class="mp-id" data-copy="${esc(model.id)}" title="Copy model ID"><code>${esc(model.id)}</code>${icon("copy")}</button>${weights ? `<a class="mp-weights" href="https://huggingface.co/${esc(weights)}" rel="noopener noreferrer" target="_blank">Model weights ${icon("out")}</a>` : ""}</p>
${model.description ? `<p class="mp-lede">${esc(model.description)}</p>` : ""}
<p class="mp-actions"><a class="mp-button mp-button-primary" href="/console">Get an API key</a> <a class="mp-button" href="#code">${icon("code")}Get the code</a></p>
</div>
<figure class="mp-art"><img class="mp-glow" src="${esc(artUrl(model))}" alt="" aria-hidden="true" decoding="async" data-remote>${art(model, "mp-art-frame", true)}</figure>
</header>
</div></div>
<nav class="mp-nav mp-subnav" aria-label="On this page"><div class="mp-in"><div class="mp-links">${sections.filter((x) => x.tab).map((x) => `<a href="#${x.id}">${icon(x.glyph)}${x.tab}</a>`).join("")}</div><a class="mp-button mp-button-primary mp-nav-cta" href="/console">Get an API key</a></div></nav>
${bands.map((found, i) => `<div class="mp-band${shade(i)}"><div class="mp-in${found.length > 1 ? " mp-pair" : ""}">
${found.map(section).join("\n")}
</div></div>`).join("\n")}
${more.items.length ? `<section class="mp-band mp-related${shade(bands.length)}" aria-labelledby="more-title"><div class="mp-in"><h2 id="more-title">${esc(more.title)}</h2><ul class="mp-grid">${more.items.map((m) => card(m)).join("")}</ul><p><a class="mp-button" href="/marketplace.html">All ${models.length} models ${icon("arrow")}</a></p></div></section>` : ""}
</article>`;
    return shell({
      title, description, url: model.url, alternate: `${model.url}.md`, body,
      ld: {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Models", item: `${SITE}/marketplace.html` },
          { "@type": "ListItem", position: 2, name: model.name, item: `${SITE}${model.url}` },
        ],
      },
    });
  }

  /*
   * Plain links to every model page, written into the marketplace at build time.
   * The marketplace draws its cards with JavaScript, a screenful at a time, so
   * this is how search engines and agents find the rest.
   */
  function directory(models) {
    const groups = KINDS.map(([kind]) => {
      const inKind = models.filter((m) => m.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
      return inKind.length ? `<h2>${KIND_NOUN[kind]} models</h2>
<ul>${inKind.map((m) => `<li><a href="${m.url}">${esc(m.name)}</a></li>`).join("")}</ul>` : "";
    }).filter(Boolean);
    return `<details class="model-directory">
<summary>All ${models.length} cloud models, with pricing and API details</summary>
${groups.join("\n")}
</details>`;
  }

  function pricingLines(model, cell) {
    const parts = model.kind === "3d" ? componentsOf(model.raw) : null;
    if (!parts) return ratesOf(model.raw, model.kind).map((r) => `- ${cell(r.label)}: ${rateText(r)}`);
    return [
      `Per model, one choice from each group. A request with no options costs ${money(parts.standard)}.`,
      ...parts.groups.flatMap((group) => [
        "", `### ${cell(group.label)} (${group.addon ? "add-on" : "base rate"})`, "",
        ...group.options.map((o) => `- ${cell(o.label)}: ${group.addon ? "+" : ""}${money(o.price)}${o.params.length ? ` (\`${o.params.join(", ")}\`)` : ""}${o.standard ? ", default" : ""}`),
      ]),
    ];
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
      ...pricingLines(model, cell),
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

  return { modelPage, directory, markdownPage, calculatorSpec, primary, standing };
};
