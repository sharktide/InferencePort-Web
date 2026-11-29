export interface ModelProvider {
  domain: string;
  name: string;
  website: string;
}

const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const ROUTERS = new Set(["openrouter.ai", "pollinations.ai", "gpu.ai", "piapi.ai", "vercel.com", "experientiallabs.ai", "vast.ai"]);
const WEBSITES: Readonly<Record<string, string>> = {
  "aws.com": "https://aws.amazon.com/bedrock/",
  "azure.com": "https://azure.microsoft.com/",
  "google.com": "https://cloud.google.com/vertex-ai",
};

// Only display named identities supplied by the curated public model catalog.
// Do not infer a vetted provider from a publisher, an upstream ID or a bare URL.
export function modelProviders(value: unknown): ModelProvider[] {
  if (!Array.isArray(value)) return [];
  const providers: ModelProvider[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || typeof entry.domain !== "string" || typeof entry.name !== "string") continue;
    const domain = entry.domain.trim().toLowerCase();
    const name = entry.name.trim();
    if (domain.length > 253 || !DOMAIN.test(domain) || !name || ROUTERS.has(domain) || seen.has(domain)) continue;
    seen.add(domain);
    providers.push({ domain, name, website: WEBSITES[domain] ?? `https://${domain}` });
  }
  return providers;
}

export function providerLogoUrl(domain: string, theme: "light" | "dark"): string {
  return `https://cdn.brandfetch.io/${encodeURIComponent(domain)}?c=1idhv9JFxNDhJr50XTx${theme === "dark" ? "&theme=dark" : ""}`;
}
