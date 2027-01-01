/* Marketplace provider disclosures use only named, curated catalog identities. */
(function () {
  "use strict";

  const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  const routers = new Set(["openrouter.ai", "pollinations.ai", "gpu.ai", "piapi.ai", "vercel.com", "experientiallabs.ai", "vast.ai"]);
  const websites = {
    "aws.com": "https://aws.amazon.com/bedrock/",
    "azure.com": "https://azure.microsoft.com/",
    "google.com": "https://cloud.google.com/vertex-ai",
  };
  const vetted = "Vetted by InferencePort Trust & Safety";

  function normalizeProviders(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const result = [];
    for (const entry of value) {
      if (!entry || typeof entry.domain !== "string" || typeof entry.name !== "string") continue;
      const domain = entry.domain.trim().toLowerCase();
      const name = entry.name.trim();
      if (!name || domain.length > 253 || !domainPattern.test(domain) || routers.has(domain) || seen.has(domain)) continue;
      seen.add(domain);
      result.push({ domain, name, website: websites[domain] || "https://" + domain });
    }
    return result;
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function icon(kind) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("aria-hidden", "true");
    const addPath = (attrs) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      for (const [key, value] of Object.entries(attrs)) path.setAttribute(key, value);
      svg.append(path);
    };
    if (kind === "verified") {
      svg.setAttribute("class", "provider-verified");
      addPath({ fill: "currentColor", d: "M12 1.5l3.1 2.7 4.1.3 1.1 4 2.2 3.5-2.2 3.5-1.1 4-4.1.3L12 22.5l-3.1-2.7-4.1-.3-1.1-4L1.5 12l2.2-3.5 1.1-4 4.1-.3z" });
      addPath({ d: "m7.6 12 2.9 2.9 5.9-5.9", fill: "none", stroke: "#fff", "stroke-width": "1.9", "stroke-linecap": "round", "stroke-linejoin": "round" });
    } else {
      svg.setAttribute("class", kind === "chevron" ? "provider-chevron" : "provider-external");
      addPath({ d: kind === "chevron" ? "m6 9 6 6 6-6" : "M7 17 17 7M7 7h10v10", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" });
    }
    return svg;
  }

  function badge() {
    const el = element("span", "provider-verification");
    el.title = vetted;
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", vetted);
    el.append(icon("verified"));
    return el;
  }

  function logo(provider) {
    const wrapper = element("span", "provider-logo");
    wrapper.title = provider.name;
    wrapper.setAttribute("aria-hidden", "true");
    const fallback = element("span", "provider-logo-fallback", Array.from(provider.name)[0].toUpperCase());
    const img = element("img", "provider-logo-image");
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => { img.hidden = true; });
    img.addEventListener("load", () => { img.hidden = false; });
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    img.src = "https://cdn.brandfetch.io/" + encodeURIComponent(provider.domain) + "?c=1idhv9JFxNDhJr50XTx" + (dark ? "&theme=dark" : "");
    wrapper.append(fallback, img);
    return wrapper;
  }

  function createProviderDisclosure(value) {
    const providers = normalizeProviders(value);
    if (!providers.length) return null;
    const details = element("details", "provider-disclosure");
    details.setAttribute("name", "marketplace-model-providers");
    const summary = element("summary", "provider-summary");
    const label = element("span", "provider-summary-label", providers.length + (providers.length === 1 ? " provider" : " providers"));
    label.append(badge());
    const logos = element("span", "provider-logo-strip");
    logos.setAttribute("aria-hidden", "true");
    providers.slice(0, 3).forEach(provider => logos.append(logo(provider)));
    if (providers.length > 3) logos.append(element("span", "provider-overflow", "+" + (providers.length - 3)));
    summary.append(label, logos, icon("chevron"));

    const body = element("div", "provider-disclosure-body");
    const list = element("ul", "provider-list");
    for (const provider of providers) {
      const item = element("li");
      const link = element("a", "provider-link");
      link.href = provider.website;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const name = element("span", "provider-name", provider.name);
      name.append(badge());
      link.append(logo(provider), name, icon("external"), element("span", "visually-hidden", " (opens in a new tab)"));
      item.append(link);
      list.append(item);
    }
    body.append(list);
    details.append(summary, body);
    return details;
  }

  const SHIELD = "M12 3 4.5 6v5.6c0 4.6 3.1 8.2 7.5 9.4 4.4-1.2 7.5-4.8 7.5-9.4V6z";
  const CHECK = "m8.7 11.8 2.3 2.3 4.4-4.5";
  // Filled shield: full ZDR. Outlined check: abuse monitoring only. Exclamation: provider
  // may keep or train on data. Question mark: not confirmed.
  const SHIELDS = {
    zdr: [{ d: SHIELD, fill: "currentColor" }, { d: CHECK, check: true }],
    ok: [{ d: SHIELD }, { d: CHECK }],
    warn: [{ d: SHIELD }, { d: "M12 8v4.6M12 16h.01" }],
    unknown: [{ d: SHIELD }, { d: "M10 9.7a2 2 0 1 1 2.8 1.9c-.5.3-.8.6-.8 1.2M12 16.2h.01" }],
  };

  // Keep the wording in sync with console/src/lib/modelProviders.ts.
  // Shows nothing until the catalog publishes data_policy for a model.
  function dataPolicyBadge(policy) {
    if (!policy || typeof policy !== "object") return null;
    const training = policy.training === true
      ? { label: "Trains on prompts", note: "Prompts and outputs may be used to train or improve models." }
      : policy.training === false
        ? { label: "No training", note: "Prompts and outputs are not used to train models." }
        : { label: "Training not confirmed", note: "We have not confirmed whether prompts are used for training." };
    const abuseOnly = policy.content_access === "abuse_monitoring_only";
    const retention = policy.content_access === "provider"
      ? { tone: "warn", label: "Provider may keep data", note: "The model's provider may keep and use your prompts and outputs for its own purposes, such as improving its products." }
      : abuseOnly && policy.zero_data_retention === true
        ? { tone: "zdr", label: "Full ZDR", note: "Prompts and outputs are not stored after a live request. Batches and files you save are stored." }
        : abuseOnly
          ? { tone: "ok", label: "Abuse monitoring only", note: "Prompts and outputs may be stored for a time and are only used for abuse monitoring." }
          : { tone: "unknown", label: "Data use not confirmed", note: "We have not confirmed how long prompts and outputs are kept or what they are used for." };
    // A green shield needs both halves confirmed.
    const tone = policy.training === true ? "warn"
      : retention.tone !== "warn" && policy.training !== false ? "unknown" : retention.tone;
    return {
      tone,
      label: training.label + " \u00b7 " + retention.label,
      note: training.note + " " + retention.note,
      paths: SHIELDS[tone].map((path) => ({
        d: path.d,
        fill: path.fill || "none",
        stroke: path.check && tone === "zdr" ? "var(--surface, #fff)" : "currentColor",
      })),
    };
  }

  function shield(badge) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "data-policy-shield");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("aria-hidden", "true");
    for (const attrs of badge.paths) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      for (const [key, value] of Object.entries(attrs)) path.setAttribute(key, value);
      path.setAttribute("stroke-width", "1.8");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      svg.append(path);
    }
    return svg;
  }

  function createDataPolicy(policy) {
    const badge = dataPolicyBadge(policy);
    if (!badge) return null;
    const line = element("p", "data-policy is-" + badge.tone);
    line.title = badge.note;
    line.append(shield(badge), element("span", "data-policy-label", badge.label));
    return line;
  }

  window.InferencePortMarketplaceProviders = { normalizeProviders, createProviderDisclosure, dataPolicyBadge, createDataPolicy };
})();

/* Service tier pills use one color per tier and explain the tier on hover. */
(function () {
  "use strict";

  const DESCRIPTION_FALLBACK = "Model-specific service tier with its own speeds and prices.";
  const DESCRIPTIONS = {
    standard: "Standard priority speeds and prices.",
    spot: "Discount variant for excess capacity. Can be removed at any time.",
    flex: "Reduced speeds at reduced costs.",
    fast: "Faster responses than standard, at a higher price.",
    ultrafast: "Fastest responses with top priority. Highest cost.",
    priority: "Higher routing priority for faster responses. Costs more than standard.",
    prime: "Premium tier with priority access to capacity. Costs more than standard.",
  };
  // Keep in sync with console/src/components/console/ServiceTierStyling.tsx.
  const TONES = {
    standard: { light: ["#047857", "rgba(16, 185, 129, 0.12)", "rgba(16, 185, 129, 0.28)"], dark: ["#34d399", "rgba(16, 185, 129, 0.14)", "rgba(52, 211, 153, 0.30)"] },
    spot: { light: ["#b45309", "rgba(245, 158, 11, 0.14)", "rgba(217, 119, 6, 0.30)"], dark: ["#fbbf24", "rgba(245, 158, 11, 0.16)", "rgba(251, 191, 36, 0.34)"] },
    flex: { light: ["#1d4ed8", "rgba(59, 130, 246, 0.12)", "rgba(59, 130, 246, 0.30)"], dark: ["#60a5fa", "rgba(59, 130, 246, 0.16)", "rgba(96, 165, 250, 0.34)"] },
    fast: { light: ["#0e7490", "rgba(6, 182, 212, 0.12)", "rgba(8, 145, 178, 0.30)"], dark: ["#22d3ee", "rgba(6, 182, 212, 0.16)", "rgba(34, 211, 238, 0.34)"] },
    ultrafast: { light: ["#a21caf", "rgba(217, 70, 239, 0.12)", "rgba(192, 38, 211, 0.30)"], dark: ["#e879f9", "rgba(217, 70, 239, 0.16)", "rgba(232, 121, 249, 0.34)"] },
    priority: { light: ["#6d28d9", "rgba(139, 92, 246, 0.12)", "rgba(124, 58, 237, 0.30)"], dark: ["#a78bfa", "rgba(139, 92, 246, 0.16)", "rgba(167, 139, 250, 0.34)"] },
    prime: { light: ["#be123c", "rgba(244, 63, 94, 0.12)", "rgba(225, 29, 72, 0.30)"], dark: ["#fb7185", "rgba(244, 63, 94, 0.16)", "rgba(251, 113, 133, 0.34)"] },
    other: { light: ["#475569", "rgba(100, 116, 139, 0.12)", "rgba(100, 116, 139, 0.28)"], dark: ["#94a3b8", "rgba(100, 116, 139, 0.18)", "rgba(148, 163, 184, 0.32)"] },
  };

  function baseTier(name) {
    return String(name || "").trim().toLowerCase().split(/[-_]/)[0];
  }

  function toneFor(name) {
    const normalized = String(name || "").trim().toLowerCase();
    return TONES[normalized] ? normalized : TONES[baseTier(name)] ? baseTier(name) : "other";
  }

  function descriptionFor(name) {
    const normalized = String(name || "").trim().toLowerCase();
    return DESCRIPTIONS[normalized] || DESCRIPTIONS[baseTier(name)] || DESCRIPTION_FALLBACK;
  }

  function decorateTierPills() {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    document.querySelectorAll(".tier-pill").forEach((pill) => {
      const name = pill.textContent || "";
      const [color, background, border] = TONES[toneFor(name)][dark ? "dark" : "light"];
      pill.style.color = color;
      pill.style.backgroundColor = background;
      pill.style.borderColor = border;
      pill.style.cursor = "help";
      pill.title = descriptionFor(name);
    });
  }

  function startTierStyles() {
    if (typeof document.querySelectorAll !== "function" || typeof MutationObserver !== "function") return;
    decorateTierPills();
    let scheduled = false;
    const nextFrame = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (fn) => setTimeout(fn, 0);
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      nextFrame(() => {
        scheduled = false;
        decorateTierPills();
      });
    };
    new MutationObserver(schedule).observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startTierStyles);
  else startTierStyles();
})();
