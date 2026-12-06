// Onboarding is a UX preference, never an authorization or billing signal.
export const ONBOARDING_KEY = "console_onboarding_v1";
// Rollout guard: do not surprise accounts created before this feature.
export const ONBOARDING_START = Date.parse("2026-12-05T00:00:00Z");
export const NEW_ACCOUNT_WINDOW = 7 * 24 * 60 * 60 * 1000;
export function eligibleForWelcome(createdAt: string, metadata: Record<string, unknown>, now = Date.now()): boolean {
  const created = Date.parse(createdAt);
  return Number.isFinite(created) && created >= ONBOARDING_START && created <= now &&
    now - created <= NEW_ACCOUNT_WINDOW && metadata[ONBOARDING_KEY] !== true;
}
