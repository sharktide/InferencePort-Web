"use client";

import { useState, useEffect, useCallback } from "react";
import panel from "./panels/Panel.module.css";
import billing from "./panels/BillingPanel.module.css";
import styles from "./AutoTopUp.module.css";

type Pack = { pack: string; credits: number; cents: number };
type Card = { id: string; label: string; type?: string };
type State = {
  packs: Pack[];
  settings:
    | (Pack & {
        consent_id: string;
        monthly_limit: number;
        paid_count: number;
        enabled: boolean;
        pending: boolean;
        threshold: number;
        card: string;
        outcome: string | null;
      })
    | null;
};
const price = (p: Pack) => "$" + (p.cents / 100).toFixed(2);

export default function AutoTopUp({ token, apiBase }: { token: string; apiBase: string }) {
  const [data, setData] = useState<State>();
  const [cards, setCards] = useState<Card[]>();
  const [method, setMethod] = useState("");
  const [packId, setPack] = useState("");
  const [threshold, setThreshold] = useState("2");
  const [limit, setLimit] = useState("3");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = data?.settings;
  const pack = data?.packs.find((p) => p.pack === packId);
  const card = cards?.find((c) => c.id === method);
  const valid =
    Number.isInteger(Number(limit)) &&
    Number(limit) >= 1 &&
    Number(limit) <= 10000 &&
    !!pack &&
    !!card &&
    Number(threshold) > 0 &&
    Number(threshold) <= pack.credits;

  const request = useCallback(
    async (path = "", body?: object) => {
      const r = await fetch(apiBase + "/v1/credits/auto-topup" + path, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const result = await r.json();
      if (!r.ok)
        throw new Error(
          typeof result.detail === "string"
            ? result.detail
            : "Unable to update auto top-up. Refresh billing.",
        );
      return result;
    },
    [apiBase, token],
  );

  useEffect(() => {
    let active = true;
    request()
      .then((d) => {
        if (active) setData(d);
      })
      .catch(() => {
        if (active) setError("Unable to load auto top-up settings.");
      });
    return () => {
      active = false;
    };
  }, [request]);

  useEffect(() => {
    if (!current?.pending || busy) return;
    let active = true;
    const timer = window.setTimeout(() => {
      request()
        .then((d) => {
          if (active) setData(d);
        })
        .catch(() => {
          if (active) setError("Refresh to check your payment status.");
        });
    }, 15000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [current, busy, request]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check billing and try again.");
      try {
        setData(await request());
      } catch {
        /* Keep the original error and reload action. */
      }
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    setCards(undefined);
    setConsent(false);
    setData(undefined);
    setData(await request());
  }
  async function configure() {
    const list: Card[] = await request("/cards", {});
    setCards(list);
    setMethod(list[0]?.id || "");
    setLimit(String(current?.monthly_limit ?? 3));
    setPack(data?.packs[0]?.pack || "");
    setConsent(false);
  }
  async function addCard() {
    const url = new URL((await request("/setup", {})).url);
    if (url.origin !== "https://checkout.stripe.com") throw new Error("Unexpected Stripe URL.");
    window.location.assign(url.href);
  }

  return (
    <section className={panel.card + " " + panel.wide} aria-label="Auto top-up">
      <div className={styles.row}>
        <div>
          <div className={panel.heading}>
            Auto top-up {data && <span className={styles.status}>{current?.enabled ? "On" : "Off"}</span>}
          </div>
          <p className={panel.muted}>
            {current?.enabled ? (
              <>
                Below {current.threshold} credits, charge {price(current)} USD to {current.card} for{" "}
                {current.credits} credits. {current.paid_count} of {current.monthly_limit} top-ups used this
                month. Disable to change settings.
              </>
            ) : (
              "Automatically buy a credit pack when your personal wallet runs low."
            )}
          </p>
        </div>
        {current?.enabled ? (
          <button
            type="button"
            disabled={busy}
            className={billing.cancelBtn}
            onClick={() =>
              run(async () => {
                await request("/disable", {});
                await refresh();
              })
            }
          >
            Disable auto top-up
          </button>
        ) : (
          data &&
          !cards &&
          !current?.pending && (
            <button type="button" className="ghost" disabled={busy} onClick={() => run(configure)}>
              Set up auto top-up
            </button>
          )
        )}
      </div>
      {current?.enabled && current.paid_count >= current.monthly_limit && (
        <p role="status">
          Monthly limit reached. Automatic purchases resume on the first of next month (UTC).
        </p>
      )}
      {current?.pending && (
        <p role="status">
          A top-up is pending. Disabling stops future purchases. This payment may still complete.{" "}
          <button className="ghost" disabled={busy} onClick={() => run(refresh)}>
            Refresh
          </button>
        </p>
      )}
      {!current?.enabled && ["failed", "paused"].includes(current?.outcome || "") && (
        <p role="status">Auto top-up stopped. Check your payment method and pack before enabling again.</p>
      )}
      {error && (
        <div role="alert">
          {error}{" "}
          <button className="ghost" disabled={busy} onClick={() => run(refresh)}>
            Reload
          </button>
        </div>
      )}
      {cards && !current?.enabled && !current?.pending && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid || !pack || !card || !consent) return;
            void run(async () => {
              setConsent(false);
              await request("", {
                ...pack,
                threshold,
                previous_consent: current?.consent_id ?? null,
                monthly_limit: Number(limit),
                method,
                card: card.label,
                consent: "off_session_v1",
              });
              await refresh();
            });
          }}
        >
          <fieldset disabled={busy} className={styles.form}>
            {cards.length > 0 ? (
              <div className={styles.fields}>
                <label>
                  Below (credits)
                  <input
                    required
                    type="number"
                    min="0.0001"
                    step="0.0001"
                    max={pack?.credits}
                    value={threshold}
                    onChange={(e) => {
                      setThreshold(e.target.value);
                      setConsent(false);
                    }}
                  />
                </label>
                <label>
                  Buy a pack
                  <select
                    required
                    value={packId}
                    onChange={(e) => {
                      setPack(e.target.value);
                      setConsent(false);
                    }}
                  >
                    {data?.packs.map((p) => (
                      <option key={p.pack} value={p.pack}>
                        {p.credits} credits · {price(p)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Max top-ups per month
                  <input
                    required
                    type="number"
                    step="1"
                    min="1"
                    max="10000"
                    value={limit}
                    onChange={(e) => {
                      setLimit(e.target.value);
                      setConsent(false);
                    }}
                  />
                </label>
                <label>
                  Saved payment method
                  <select
                    required
                    value={method}
                    onChange={(e) => {
                      setMethod(e.target.value);
                      setConsent(false);
                    }}
                  >
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : (
              <p>No saved payment method. Add one with Stripe, then return here to enable auto top-up.</p>
            )}
            <div>
              <button type="button" className="ghost" onClick={() => run(addCard)}>
                Add payment method with Stripe ↗
              </button>
            </div>
            {pack && card && (
              <>
                {card.type === "us_bank_account" && (
                  <p className={panel.muted}>
                    Bank payments can take several business days. Credits are added once the payment clears.
                  </p>
                )}
                <p className={panel.muted}>
                  Choose a threshold up to {pack.credits} credits. You’ll get an email when enabled and for
                  each top-up. Disable anytime in Billing.
                </p>
                <label className={styles.consent}>
                  <input
                    type="checkbox"
                    required
                    checked={consent}
                    disabled={!valid}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>
                    I authorize InferencePort to charge {card.label} <strong>{price(pack)} USD</strong> for{" "}
                    {pack.credits} credits each time my balance is below {threshold || "…"} credits, even when
                    I’m offline. This can charge immediately and repeat up to {limit || "…"} times per UTC
                    calendar month
                    {valid && (
                      <> (up to {price({ ...pack, cents: pack.cents * Number(limit) })} USD at this price)</>
                    )}
                    .
                    {current?.paid_count ? (
                      <> {current.paid_count} prior top-ups count toward this month’s limit.</>
                    ) : null}
                  </span>
                </label>
                <div>
                  Unexpected charge? Please <a href="mailto:inferenceportai@gmail.com">contact support</a>{" "}
                  before filing a chargeback so we can investigate. Your dispute rights are unchanged.
                </div>
              </>
            )}
            <div className={styles.row}>
              <button type="button" className="ghost" onClick={() => setCards(undefined)}>
                Cancel
              </button>
              {card && pack && (
                <button type="submit" className={billing.upgradeBtn} disabled={!valid || !consent}>
                  Enable {price(pack)} auto top-up
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
