"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import Icon from "../Icon";
import { navigateConsole } from "./ContextSwitcher";
import styles from "./TrialCreditNotice.module.css";

interface Props {
  session: Session;
  apiBase: string;
  compact?: boolean;
  className?: string;
  onClaimed?: () => void;
}

const messages: Record<string, string> = {
  claimed: "Your $1 in promotional credits is ready to use.",
  pending: "Your payment method is still being verified. Bank verification may take longer; complete any instructions from Stripe and check again.",
  verification_failed: "Payment method verification was canceled. You can try again.",
  unsupported_payment_method: "This payment method is not eligible for trial credits.",
  card_already_used: "This payment method has already been used for a trial.",
  unsupported_card: "This payment method is not eligible for trial credits.",
  ineligible: "This account is no longer eligible for trial credits.",
  unavailable: "The trial offer is currently unavailable.",
};

export default function TrialCreditNotice({ session, apiBase, compact = false, className, onClaimed }: Props) {
  const token = session.access_token;
  const [eligible, setEligible] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [returnId, setReturnId] = useState("");
  const pending = useRef(false);
  const claimedCallback = useRef(onClaimed);
  useEffect(() => { claimedCallback.current = onClaimed; }, [onClaimed]);

  const request = useCallback(async (path: string, method = "GET", signal?: AbortSignal) => {
    const response = await fetch(apiBase + path, {
      method, headers: { Authorization: "Bearer " + token }, signal, cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Unable to load trial credits.");
    return data;
  }, [apiBase, token]);

  const reconcile = useCallback(async (id: string, signal?: AbortSignal) => {
    if (!/^cs_[a-zA-Z0-9_]+$/.test(id) || id.length > 200) {
      setError("Invalid payment method verification reference."); return;
    }
    setBusy(true); setError("");
    try {
      const data = await request("/v1/credits/trial/reconcile/" + encodeURIComponent(id), "POST", signal);
      if (signal?.aborted) return;
      setResult(data.status);
      if (data.status !== "pending") {
        setReturnId("");
        const url = new URL(window.location.href);
        if (url.searchParams.get("trial_session_id") === id) {
          url.searchParams.delete("trial_session_id");
          window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
        }
      }
      if (data.status === "claimed") {
        setEligible(false);
        claimedCallback.current?.();
      } else {
        const status = await request("/v1/credits/trial", "GET", signal);
        if (!signal?.aborted) setEligible(status.eligible === true);
      }
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : "Unable to confirm verification.");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [request]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setEligible(false); setResult(""); setError(""); setReturnId(""); setBusy(false);
    const id = !compact ? new URLSearchParams(window.location.search).get("trial_session_id") : null;
    if (id) {
      setReturnId(id);
      void reconcile(id, controller.signal);
    } else {
      void request("/v1/credits/trial", "GET", controller.signal)
        .then(data => { if (!controller.signal.aborted) setEligible(data.eligible === true); })
        .catch(() => { /* Do not advertise an unavailable or unverified offer. */ });
    }
    return () => controller.abort();
  }, [request, reconcile, compact, token]);

  async function start() {
    if (pending.current || busy) return;
    pending.current = true; setBusy(true); setError(""); setResult("");
    try {
      const data = await request("/v1/credits/trial/checkout", "POST");
      const url = new URL(data.url);
      if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com") throw new Error("Unexpected verification address.");
      window.location.assign(url.href);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start payment method verification.");
      pending.current = false; setBusy(false);
    }
  }

  if (!eligible && !result && !error && !returnId) return null;
  return (
    <aside className={className ? `${styles.notice} ${className}` : styles.notice} aria-label="Trial credits">
      <div className={styles.symbol}><Icon name={result === "claimed" ? "check-circle" : "credit-card"} size={20} aria-hidden="true" /></div>
      <div className={styles.copy}>
        <strong>{result === "claimed" ? "Trial credits claimed" : returnId ? "Payment method verification" : eligible ? "Start with $1 in free API credits" : "Trial credits"}</strong>
        {eligible && !returnId && <p>Verify and save a payment method for future top-ups you choose to make. No purchase or automatic charges.</p>}
        {busy && returnId && <p role="status">Checking verification…</p>}
        {result && <p role="status">{messages[result] || "Unable to confirm trial credits."}</p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>
      {returnId && !busy ? <button type="button" className="ghost" onClick={() => void reconcile(returnId)}>Check again</button>
        : eligible && !returnId && result !== "claimed" ? <button type="button" className={compact ? "ghost" : undefined} disabled={busy} aria-busy={busy} onClick={() => compact ? navigateConsole("billing") : void start()}>{busy ? "Opening Stripe…" : compact ? "Claim credits" : "Verify payment method & claim $1"}</button> : null}
    </aside>
  );
}
