// Service tiers for catalog models (see Lightning src/models/README.md).
//
// The public catalog lists tiers on each base model entry as `service_tiers`
// (for example ["standard", "flex"]) and publishes each tier's pricing fields
// in `service_tier_pricing`. Clients select a tier by appending `:<tier>` to
// the model id, so `model:tier` can be sent anywhere a model is accepted.
// `standard`, `auto` and `default` select the base model. Every catalog model
// has the implicit `standard` tier.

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

/** Tiers for a model: every catalog model has the implicit standard tier. */
export function serviceTierOptions(model: any): string[] {
  return [STANDARD_TIER, ...modelServiceTiers(model)];
}

export function tierLabel(tier: string): string {
  const normalized = String(tier || "").trim().toLowerCase();
  if (!normalized) return "";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export type TierTone = "standard" | "spot" | "flex" | "fast" | "ultrafast" | "priority" | "prime" | "other";

const TIER_INFO: Record<string, { tone: TierTone; description: string }> = {
  standard: { tone: "standard", description: "Standard priority speeds and prices." },
  spot: { tone: "spot", description: "Discount variant for excess capacity. Can be removed at any time." },
  flex: { tone: "flex", description: "Reduced speeds at reduced costs." },
  fast: { tone: "fast", description: "Faster responses than standard, at a higher price." },
  ultrafast: { tone: "ultrafast", description: "Fastest responses with top priority. Highest cost." },
  priority: { tone: "priority", description: "Higher routing priority for faster responses. Costs more than standard." },
  prime: { tone: "prime", description: "Premium tier with priority access to capacity. Costs more than standard." },
};

const OTHER_TIER_DESCRIPTION = "Model-specific service tier with its own speeds and prices.";

function tierInfo(tier: string): { tone: TierTone; description: string } | null {
  const normalized = String(tier || "").trim().toLowerCase();
  if (!normalized) return null;
  // Prefixed variants such as `flex-2` or `priority_1` share the base tier's tone and description.
  const base = normalized.split(/[-_]/)[0];
  return TIER_INFO[normalized] ?? TIER_INFO[base] ?? null;
}

/** Color tone key for a service tier. */
export function tierTone(tier: string): TierTone {
  return tierInfo(tier)?.tone ?? "other";
}

/** Short explanation shown when a user hovers over a service tier. */
export function tierDescription(tier: string): string {
  return tierInfo(tier)?.description ?? OTHER_TIER_DESCRIPTION;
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
  "is_free",
];

function tierPricingSnapshot(model: any, tier: string): Record<string, any> | null {
  const published = model?.service_tier_pricing;
  if (!published || typeof published !== "object" || Array.isArray(published)) return null;
  const snapshot = published[tier];
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  return snapshot;
}

/** True when the catalog published pricing fields for a non-standard tier. */
export function hasPublishedTierPricing(model: any, tier: string): boolean {
  if (!isServiceTierName(tier)) return true;
  const snapshot = tierPricingSnapshot(model, tier);
  if (!snapshot) return false;
  return TIER_PRICING_FIELDS.some(
    (field) => field !== "is_free" && field !== "billing_unit" && Object.prototype.hasOwnProperty.call(snapshot, field),
  );
}

/**
 * Model view priced for an exact tier. Returns the base model when the tier
 * is standard or has no published pricing (callers check
 * `hasPublishedTierPricing` before showing a rate).
 */
export function modelForServiceTier(model: any, tier: string): any {
  if (!model || typeof model !== "object") return model;
  const normalized = String(tier || "").trim().toLowerCase();
  if (!isServiceTierName(normalized) || !hasPublishedTierPricing(model, normalized)) return model;
  const variant: any = { ...model, service_tier: normalized };
  for (const field of TIER_PRICING_FIELDS) delete variant[field];
  Object.assign(variant, tierPricingSnapshot(model, normalized));
  return variant;
}

/**
 * Expand catalog entries into selectable base and tier variants. Each tier
 * variant keeps the base capabilities and gets its canonical `base:tier` id,
 * so studios can send it directly as `model`. Tier pricing replaces base
 * pricing when the catalog publishes it; otherwise base prices are omitted so
 * cards and pickers never show the wrong rate.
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
      delete variant.service_tier_pricing;
      if (hasPublishedTierPricing(model, tier)) {
        Object.assign(variant, tierPricingSnapshot(model, tier));
      }
      expanded.push(variant);
    }
  }
  return expanded;
}
