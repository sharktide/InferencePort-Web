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

export type DataPolicyTone = "zdr" | "ok" | "warn" | "unknown";

export interface DataPolicyBadge {
  tone: DataPolicyTone;
  label: string;
  note: string;
}

// Keep the wording in sync with scripts/marketplace-providers.js.
// Null until the catalog publishes data_policy for a model.
export function dataPolicyBadge(value: unknown): DataPolicyBadge | null {
  if (!value || typeof value !== "object") return null;
  const policy = value as { training?: unknown; content_access?: unknown; zero_data_retention?: unknown };
  const training = policy.training === true
    ? { label: "Trains on prompts", note: "Prompts and outputs may be used to train or improve models." }
    : policy.training === false
      ? { label: "No training", note: "Prompts and outputs are not used to train models." }
      : { label: "Training not confirmed", note: "We have not confirmed whether prompts are used for training." };
  const abuseOnly = policy.content_access === "abuse_monitoring_only";
  const retention: DataPolicyBadge = policy.content_access === "provider"
    ? { tone: "warn", label: "Provider may keep data", note: "The model's provider may keep and use your prompts and outputs for its own purposes, such as improving its products." }
    : abuseOnly && policy.zero_data_retention === true
      ? { tone: "zdr", label: "Full ZDR", note: "Prompts and outputs are not stored after a live request. Batches and files you save are stored." }
      : abuseOnly
        ? { tone: "ok", label: "Abuse monitoring only", note: "Prompts and outputs may be stored for a time and are only used for abuse monitoring." }
        : { tone: "unknown", label: "Data use not confirmed", note: "We have not confirmed how long prompts and outputs are kept or what they are used for." };
  // A green shield needs both halves confirmed.
  const tone: DataPolicyTone = policy.training === true ? "warn"
    : retention.tone !== "warn" && policy.training !== false ? "unknown" : retention.tone;
  return { tone, label: `${training.label} \u00b7 ${retention.label}`, note: `${training.note} ${retention.note}` };
}
