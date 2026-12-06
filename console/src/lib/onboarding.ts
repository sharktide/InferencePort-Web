// Onboarding is a UX preference, never an authorization or billing signal.
export const ONBOARDING_KEY = "console_onboarding_v1";
export const ONBOARDING_START = Date.parse("2026-12-05T00:00:00Z");
export function isOnboardingAccount(createdAt: string, now = Date.now()): boolean {
  const created = Date.parse(createdAt);
  return Number.isFinite(created) && created >= ONBOARDING_START && created <= now;
}
export function eligibleForWelcome(createdAt: string, metadata: Record<string, unknown>, now = Date.now()): boolean {
  return isOnboardingAccount(createdAt, now) && metadata[ONBOARDING_KEY] !== true;
}
