/** Monthly P2G credit-pack subscriptions. Unrelated to Generation API plans. */

export interface SubscriptionTerms {
  enabled: boolean;
  bonus_every_months: number;
  bonus_percent: number;
}

export interface SubscriptionPack {
  pack_id: string;
  credits: number;
  amount_cents: number;
  currency: string;
}

export interface CreditSubscription {
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: number | null;
  current: SubscriptionPack;
  pending: SubscriptionPack | null;
}

export interface CreditSubscriptionState {
  terms: SubscriptionTerms;
  subscription: CreditSubscription | null;
  loyalty: { months_paid: number; paid_cents: number } | null;
}

export type BuyOption = "once" | "subscribe" | "switch";

const CHANGEABLE = ["active", "trialing"];

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export const renewalDate = (seconds: number | null) =>
  seconds ? new Date(seconds * 1000).toLocaleDateString(undefined, { dateStyle: "medium" }) : "the next renewal";

/** The pack the subscription will bill at its next renewal. */
export const upcomingPack = (subscription: CreditSubscription) => subscription.pending || subscription.current;

/** Bonus earned by one full set of undiscounted months of this pack. */
export function fullBonusCents(terms: SubscriptionTerms, packUsd: number) {
  return Math.floor((Math.round(packUsd * 100) * terms.bonus_every_months * terms.bonus_percent) / 100);
}

/** Bonus earned so far, from what was actually charged. */
export function accruedBonusCents(state: CreditSubscriptionState) {
  return Math.floor(((state.loyalty?.paid_cents || 0) * state.terms.bonus_percent) / 100);
}

export const canChangePack = (subscription: CreditSubscription) =>
  CHANGEABLE.includes(subscription.status) && !subscription.cancel_at_period_end;

/** What pressing Buy on a pack offers. Without subscription data only one-time purchase is offered. */
export function buyOptions(state: CreditSubscriptionState | null, packId: string): BuyOption[] {
  if (!state?.terms.enabled) return ["once"];
  const subscription = state.subscription;
  if (!subscription) return ["once", "subscribe"];
  if (canChangePack(subscription) && upcomingPack(subscription).pack_id !== packId) return ["once", "switch"];
  return ["once"];
}
