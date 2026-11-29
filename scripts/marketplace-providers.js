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

  window.InferencePortMarketplaceProviders = { normalizeProviders, createProviderDisclosure };
})();
