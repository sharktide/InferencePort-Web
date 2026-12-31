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

export interface DataPolicyTag {
  label: string;
  note: string;
  warn?: boolean;
}

// Keep the wording in sync with scripts/marketplace-providers.js.
// Empty until the catalog publishes data_policy for a model.
export function dataPolicyTags(value: unknown): DataPolicyTag[] {
  if (!value || typeof value !== "object") return [];
  const policy = value as { training?: unknown; content_access?: unknown; zero_data_retention?: unknown };
  const training: DataPolicyTag = policy.training === true
    ? { label: "Trains on prompts", note: "Prompts and outputs may be used to train or improve models.", warn: true }
    : policy.training === false
      ? { label: "No training", note: "Prompts and outputs are not used to train models." }
      : { label: "Training not confirmed", note: "We have not confirmed whether prompts are used for training." };
  const access: DataPolicyTag = policy.content_access === "abuse_monitoring_only"
    ? { label: "Read for abuse monitoring only", note: "Prompts and outputs are read only to monitor for abuse." }
    : policy.content_access === "provider"
      ? { label: "Provider reads data", note: "The model's provider may keep and read your prompts and outputs for its own purposes, such as improving its products.", warn: true }
      : { label: "Access not confirmed", note: "We have not confirmed what prompts and outputs may be read or used for on this route." };
  const retention: DataPolicyTag = policy.zero_data_retention === true
    ? { label: "Zero data retention", note: "Prompts and outputs are not stored after a live request. Batches and files you save are stored." }
    : { label: "No zero data retention", note: "Prompts and outputs may be stored for a time by us or a provider." };
  return [training, access, retention];
}
