"use client";

import { useEffect, useRef } from "react";
import modalStyles from "../Modal.module.css";
import styles from "./panels/Panel.module.css";
import billingStyles from "./panels/BillingPanel.module.css";
import {
  accruedBonusCents, buyOptions, canChangePack, fullBonusCents, money, renewalDate, upcomingPack,
  type BuyOption, type CreditSubscriptionState,
} from "../../lib/creditSubscription";

/** Shown after Buy: one-time purchase, or subscribe to (or switch to) the same pack monthly. */
export function BuyDialog({ pack, state, onChoose, onClose }: {
  pack: any;
  state: CreditSubscriptionState;
  onChoose: (option: BuyOption) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);

  const options = buyOptions(state, pack.id);
  const { terms, subscription } = state;
  const price = `$${Number(pack.amountUsd).toFixed(2)}`;
  const bonus = money(fullBonusCents(terms, Number(pack.amountUsd))).slice(1);
  const onThisPack = subscription && upcomingPack(subscription).pack_id === pack.id;

  return (
    <dialog ref={ref} className={`${modalStyles.modal} ${billingStyles.buyDialog}`} aria-labelledby="buy-dialog-title" onClose={onClose}>
      <h2 id="buy-dialog-title" className={modalStyles.title}>{pack.label} credit pack</h2>
      <div className={billingStyles.buyChoices}>
        <button type="button" className="ghost" onClick={() => onChoose("once")}>
          <strong>Buy once</strong>
          <span>{price} today for {Number(pack.credits).toFixed(2)} credits.</span>
        </button>
        {options.includes("subscribe") && (
          <button type="button" className="ghost" onClick={() => onChoose("subscribe")}>
            <strong>Subscribe monthly</strong>
            <span>
              {price} per month for {Number(pack.credits).toFixed(2)} credits, until you cancel.
              Every {terms.bonus_every_months} paid months you also get {bonus} bonus credits ({terms.bonus_percent}% of what you paid).
            </span>
          </button>
        )}
        {options.includes("switch") && subscription && (
          <button type="button" className="ghost" onClick={() => onChoose("switch")}>
            <strong>Switch monthly pack to {price}</strong>
            <span>
              Takes effect on {renewalDate(subscription.current_period_end)}. Nothing is charged today and your bonus progress is kept.
            </span>
          </button>
        )}
      </div>
      {onThisPack && <p className={modalStyles.message}>Your monthly subscription is already set to this pack.</p>}
      <p className={modalStyles.message}>Coupon codes can be entered at checkout.</p>
      <div className={modalStyles.actions}>
        <button type="button" className={modalStyles.cancelBtn} onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}

export function SubscriptionCard({ state, busy, onAction, onKeepCurrent }: {
  state: CreditSubscriptionState;
  busy: boolean;
  onAction: (action: "cancel" | "resume" | "payment-method") => void;
  onKeepCurrent: (packId: string) => void;
}) {
  const { subscription, terms, loyalty } = state;
  if (!subscription) return null;
  const { current, pending } = subscription;
  const unpaid = !["active", "trialing"].includes(subscription.status);
  const date = renewalDate(subscription.current_period_end);

  return (
    <section className={`${styles.card} ${styles.wide}`}>
      <div className={styles.heading}>Monthly credit subscription</div>
      <p className={`${styles.muted} ${styles.tiny}`}>Tops up your pay-as-you-go wallet each month. It is not a Generation API plan.</p>
      {unpaid && <p className={styles.tiny} role="alert">Your last payment did not go through. Update your payment method to keep receiving credits.</p>}
      <div className={styles.statGrid}>
        <div className={styles.statArticle}>
          <span className={styles.statLabel}>Monthly pack</span>
          <strong className={styles.statValue}>{money(current.amount_cents)} · {current.credits.toFixed(2)} credits</strong>
        </div>
        <div className={styles.statArticle}>
          <span className={styles.statLabel}>{subscription.cancel_at_period_end ? "Ends on" : "Renews on"}</span>
          <strong className={styles.statValue}>{date}</strong>
        </div>
        <div className={styles.statArticle}>
          <span className={styles.statLabel}>Loyalty bonus</span>
          <strong className={styles.statValue}>{loyalty?.months_paid || 0} of {terms.bonus_every_months} paid months</strong>
          <div className={`${styles.muted} ${styles.tiny}`}>{money(accruedBonusCents(state)).slice(1)} bonus credits earned so far</div>
        </div>
      </div>
      {pending && !subscription.cancel_at_period_end && (
        <p className={styles.tiny} role="status">
          Changes to {money(pending.amount_cents)} for {pending.credits.toFixed(2)} credits on {date}.{" "}
          {canChangePack(subscription) && (
            <button type="button" className="ghost" disabled={busy} onClick={() => onKeepCurrent(current.pack_id)}>Keep current pack</button>
          )}
        </p>
      )}
      {!subscription.cancel_at_period_end && (
        <p className={`${styles.muted} ${styles.tiny}`}>To change packs, press Add credits on another pack. Cancelling resets bonus progress.</p>
      )}
      <div className={billingStyles.subActions}>
        <button type="button" className={billingStyles.portalBtn} disabled={busy} onClick={() => onAction("payment-method")}>Update payment method</button>
        {subscription.cancel_at_period_end ? (
          <button type="button" className={billingStyles.upgradeBtn} disabled={busy} onClick={() => onAction("resume")}>Resume subscription</button>
        ) : (
          <button type="button" className={billingStyles.cancelBtn} disabled={busy} onClick={() => onAction("cancel")}>Cancel monthly credits</button>
        )}
      </div>
    </section>
  );
}
