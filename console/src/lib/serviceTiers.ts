// Service tiers for catalog models (see Lightning src/models/README.md).
//
// The public catalog lists non-standard tier names on each base model entry as
// `service_tiers` (for example ["standard", "flex"]). Clients select a tier by
// appending `:<tier>` to the model id, so `model:tier` can be sent anywhere a
// model is accepted. `standard`, `auto` and `default` select the base model.

export const STANDARD_TIER = "standard";
const RESERVED_TIERS = new Set([STANDARD_TIER, "auto", "default"]);
const TIER_NAME = /^[a-z0-9][a-z0-9_-]*$/;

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

/** Catalog model identity for behavior shared between tiers and workspace aliases. */
export function baseModelId(model: { id?: string; base_model?: string; resolved_model?: string } | undefined): string {
  return model?.resolved_model || model?.base_model || model?.id || "";
}

/** Request selector for an exact catalog model ID. */
export function modelSelector(modelId: string, tier: string): string {
  const normalized = tier.trim().toLowerCase();
  return isServiceTierName(normalized) ? `${modelId}:${normalized}` : modelId;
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
  "is_free",
];

/**
 * Expand catalog entries into selectable base and tier variants. Each tier
 * variant keeps the base capabilities and gets its canonical `base:tier` id,
 * so studios can send it directly as `model`.
 */
export function expandServiceTiers(models: any[]): any[] {
  if (!Array.isArray(models)) return [];
  const expanded: any[] = [];
  const usedIds = new Set(models.map((model) => model?.id));
  for (const model of models) {
    if (!model || typeof model !== "object") continue;
    expanded.push(model);
    const base = typeof model.id === "string" ? model.id : "";
    const tiers = modelServiceTiers(model);
    if (!base || !tiers.length) continue;
    for (const tier of tiers) {
      const id = modelSelector(base, tier);
      if (usedIds.has(id)) continue;
      usedIds.add(id);
      const variant: any = {
        ...model,
        id,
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
