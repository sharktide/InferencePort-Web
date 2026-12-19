// Service tiers for catalog models (see Lightning src/models/README.md).
//
// The public catalog lists non-standard tier names on each base model entry as
// `service_tiers` (for example ["standard", "flex"]). Clients select a tier by
// appending `:<tier>` to the model id, so `model:tier` can be sent anywhere a
// model is accepted. `standard`, `auto` and `default` select the base model.

export const STANDARD_TIER = "standard";
const RESERVED_TIERS = new Set([STANDARD_TIER, "auto", "default"]);
const TIER_NAME = /^[a-z0-9][a-z0-9_-]*$/;
const TIER_SELECTOR = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export function isServiceTierName(value: unknown): value is string {
  return typeof value === "string" && TIER_NAME.test(value) && !RESERVED_TIERS.has(value);
}

/** Non-standard tiers advertised by a catalog model, in catalog order. */
export function modelServiceTiers(model: any): string[] {
  if (!Array.isArray(model?.service_tiers)) return [];
  const seen = new Set<string>();
  const tiers: string[] = [];
  for (const value of model.service_tiers) {
    if (!isServiceTierName(value) || seen.has(value)) continue;
    seen.add(value);
    tiers.push(value);
  }
  return tiers;
}

/** Tiers a user can pick for a model: standard only when other tiers exist. */
export function serviceTierOptions(model: any): string[] {
  const tiers = modelServiceTiers(model);
  return tiers.length ? [STANDARD_TIER, ...tiers] : [];
}

/** Split `model:tier` into the base model id and normalized tier selector. */
export function splitServiceTier(value: unknown): { base: string; tier: string | null } {
  if (typeof value !== "string") return { base: "", tier: null };
  const at = value.lastIndexOf(":");
  if (at <= 0) return { base: value, tier: null };
  const suffix = value.slice(at + 1);
  if (!TIER_SELECTOR.test(suffix)) return { base: value, tier: null };
  return { base: value.slice(0, at), tier: suffix.toLowerCase() };
}

/** Base model id without a trailing `:<tier>` selector. */
export function baseModelId(value: unknown): string {
  return splitServiceTier(value).base;
}

/** Request model selector for a base model id and a service tier. */
export function modelSelector(modelId: string, tier: string): string {
  const { base } = splitServiceTier(modelId);
  const id = base || modelId;
  const normalized = typeof tier === "string" ? tier.trim().toLowerCase() : "";
  if (!normalized || RESERVED_TIERS.has(normalized)) return id;
  return `${id}:${normalized}`;
}

// The catalog only advertises tier names, not tier prices. Omit base pricing
// from tier variants so cards and model pickers do not show the base rate for
// a tier that the server bills separately.
const TIER_PRICING_FIELDS = [
  "pricing",
  "pricing_per_million_tokens",
  "input_pricing_per_million_tokens",
  "output_pricing_per_million_tokens",
  "cached_input_pricing_per_million_tokens",
  "pricing_per_image",
  "token_pricing",
  "price_per_second",
  "pricing_per_second",
  "input_price_per_second",
  "input_pricing_per_second",
  "price_per_1k_chars",
  "pricing_per_1k_chars",
  "price_per_million_bytes",
  "pricing_per_million_bytes",
  "price_per_model",
  "price_tiers",
  "realtime_pricing_per_million_tokens",
  "billing_unit",
];

/**
 * Expand catalog entries into selectable base and tier variants. Each tier
 * variant keeps the base capabilities and gets its canonical `base:tier` id,
 * so studios can send it directly as `model`.
 */
export function expandServiceTiers(models: any[]): any[] {
  if (!Array.isArray(models)) return [];
  const expanded: any[] = [];
  for (const model of models) {
    if (!model || typeof model !== "object") continue;
    expanded.push(model);
    const base = typeof model.id === "string" ? model.id : "";
    const tiers = modelServiceTiers(model);
    if (!base || !tiers.length) continue;
    for (const tier of tiers) {
      const variant: any = {
        ...model,
        id: `${base}:${tier}`,
        base_model: base,
        service_tier: tier,
        service_tiers: [],
      };
      for (const field of TIER_PRICING_FIELDS) delete variant[field];
      expanded.push(variant);
    }
  }
  return expanded;
}
