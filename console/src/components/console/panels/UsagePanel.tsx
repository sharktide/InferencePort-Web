"use client";

import { useEffect, useState } from "react";
import styles from "./Panel.module.css";
import PersonalUsageDashboard from "./PersonalUsageDashboard";
import { creditsLabel } from "./UsageBreakdownView";
import { fractionalCreditsLabel } from "../../../lib/usageAnalytics";

interface Props { session: { access_token?: string } | null; apiBase: string }
interface Meter { used?: number; limit?: number; remaining?: number }
interface LedgerEntry {
  id?: string;
  entry_type?: string;
  delta_credits?: number;
  usage_kind?: string;
  units?: number;
  unit_label?: string;
  source?: string;
  metadata?: { fractional_accrued?: number; fractional_rounding_adjustment?: number } | null;
  created_at?: string;
}
const meterList: { label: string; key: string }[] = [
  { label: "Chat · Daily", key: "cloudChatDaily" },
  { label: "Images · Daily", key: "imagesDaily" },
  { label: "Videos · Daily", key: "videosDaily" },
  { label: "Audio · Weekly", key: "audioWeekly" },
  { label: "AI Shield · Daily", key: "aiShieldDaily" },
  { label: "Server token checks · Daily", key: "verifyTokenWithEmailDaily" },
];
function formatMeter(meter?: Meter) {
  if (!meter || !Number.isFinite(meter.limit) || !Number.isFinite(meter.used)) return "No plan meter reported";
  return String(meter.used) + " / " + String(meter.limit) + " (" + String(meter.remaining ?? Math.max(0, (meter.limit || 0) - (meter.used || 0))) + " remaining)";
}
function meterPercent(meter?: Meter) {
  return meter && typeof meter.used === "number" && typeof meter.limit === "number" && meter.limit > 0
    ? Math.max(0, Math.min(100, meter.used / meter.limit * 100)) : null;
}
function formatDate(value?: string) {
  const t = Date.parse(value || "");
  return Number.isFinite(t) ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Unknown date";
}

export default function UsagePanel({ session, apiBase }: Props) {
  const token = session?.access_token;
  const sourceKey = token ? apiBase + "|" + token : "";
  type MeterState = { sourceKey: string; data: Record<string, Meter> | null; error: string };
  type WalletState = { sourceKey: string; data: LedgerEntry[] | null; error: string };
  const [meters, setMeters] = useState<MeterState | null>(null);
  const [wallet, setWallet] = useState<WalletState | null>(null);
  const [reload, setReload] = useState(0);
  const meterState = meters?.sourceKey === sourceKey ? meters : null;
  const walletState = wallet?.sourceKey === sourceKey ? wallet : null;
  const genUsage = meterState?.data ?? null;
  const ledger = walletState?.data ?? null;

  useEffect(() => {
    const controller = new AbortController();
    setMeters(null);
    setWallet(null);
    if (!token) return () => controller.abort();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]);
    const get = async (path: string) => {
      const response = await fetch(apiBase + path, {
        headers: { Authorization: "Bearer " + token }, signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "HTTP " + response.status);
      return data;
    };
    void get("/usage").then((data) => {
      if (!controller.signal.aborted) setMeters({ sourceKey, data: data.usage ?? {}, error: "" });
    }).catch((err) => {
      if (!controller.signal.aborted) setMeters({ sourceKey, data: null, error: err instanceof Error ? err.message : "Unable to load generation usage." });
    });
    void get("/v1/credits/ledger?limit=30").then((data) => {
      if (!controller.signal.aborted) setWallet({ sourceKey, data: Array.isArray(data.entries) ? data.entries : [], error: "" });
    }).catch((err) => {
      if (!controller.signal.aborted) setWallet({ sourceKey, data: null, error: err instanceof Error ? err.message : "Unable to load wallet transactions." });
    });
    return () => controller.abort();
  }, [token, apiBase, reload, sourceKey]);

  if (!session || !token) return <div className={styles.panel + " " + styles.active}><div className={styles.lockedOverlay + " " + styles.panelLock}>Sign in to view your usage.</div></div>;

  return (
    <div className={styles.panel + " " + styles.active}>
      <section className={styles.card + " " + styles.wide}>
        <PersonalUsageDashboard session={session} apiBase={apiBase} />
      </section>

      <section className={styles.card + " " + styles.wide}>
        <div className={styles.heading}>Generation plan limits <button type="button" className="ghost"  onClick={() => setReload((n) => n + 1)}>Refresh limits</button></div>
        <p className={styles.muted}>These are subscription allowances. Pay-as-you-go wallet credits are tracked separately in Personal P2G usage.</p>
        {meterState?.error && <p className={styles.muted} role="alert">Unable to load plan limits: {meterState.error}</p>}
        {!meterState ? <p className={styles.muted}>Loading plan usage…</p> : genUsage ? (
          <div className={styles.statGrid}>
            {meterList.map(({ label, key }) => {
              const meter = genUsage[key];
              const percent = meterPercent(meter);
              return (
                <div key={key} className={styles.statArticle + " " + styles.meterArticle}>
                  <span className={styles.statLabel}>{label}</span>
                  <strong className={styles.meterValue}>{formatMeter(meter)}</strong>
                  {percent !== null && (
                    <span className={styles.meterTrack + " " + (percent >= 80 ? styles.meterWarn : "")} aria-hidden="true">
                      <span className={styles.meterFill} style={{ width: percent + "%" }} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : <p className={styles.muted}>Plan usage is unavailable. Refresh to try again.</p>}
      </section>

      <section className={styles.card + " " + styles.wide}>
        <div className={styles.heading}>Wallet ledger <span className={styles.muted} style={{ fontSize: "0.8rem", fontWeight: 400 }}>Credits added, charges, and adjustments</span></div>
        <p className={styles.muted}>The latest 30 wallet entries, including purchases and credits added. For model-level charges, use the personal usage breakdown above. Eligible personal API charges below 0.0001 credits accumulate per wallet; after seven days, a positive remainder is rounded up once to 0.0001 credit and shown separately as a rounding adjustment (1 credit = $1.00; zero remainders are never charged). <a href="https://inferenceport.ai/security.html#billing-rounding" target="_blank" rel="noopener noreferrer">Billing terms</a></p>
        <div className={styles.ledger}>
          <div className={styles.ledgerHeader}><span>Transaction</span><span>Credit change</span><span>Units</span><span>Date</span></div>
          {walletState?.error && <p role="alert" className={styles.muted}>Unable to load wallet history: {walletState.error}</p>}
          {!walletState ? <p className={styles.muted}>Loading wallet transactions…</p>
            : ledger === null ? <button type="button" className="ghost" onClick={() => setReload((n) => n + 1)}>Retry wallet history</button>
            : ledger.length === 0 ? <p className={styles.muted}>No recent wallet entries.</p> : ledger.map((entry, index) => {
              const isRounding = entry.source === "fractional_rounding" || entry.usage_kind === "rounding";
              const accrued = Number(entry.metadata?.fractional_accrued || 0);
              const adjustment = Number(entry.metadata?.fractional_rounding_adjustment || 0);
              return (
                <div key={entry.id || index} className={styles.ledgerRow}>
                  <div><strong>{isRounding ? "Rounding adjustment" : (entry.entry_type || "Transaction")}</strong><div className={styles.muted}>{isRounding ? `Accrued ${fractionalCreditsLabel(accrued)} + rounding ${fractionalCreditsLabel(adjustment)}` : (entry.usage_kind || "—")}</div></div>
                  <div style={{ fontFamily: "var(--mono)", fontSize: "0.8rem" }}>
                    {Number(entry.delta_credits || 0) > 0 ? "+" : Number(entry.delta_credits || 0) < 0 ? "−" : ""}
                    {creditsLabel(Math.abs(Number(entry.delta_credits || 0)))}
                  </div>
                  <div style={{ fontFamily: "var(--mono)", fontSize: "0.8rem" }}>{isRounding || entry.units == null ? "—" : entry.units} {isRounding ? "" : (entry.unit_label || "")}</div>
                  <div className={styles.muted}>{formatDate(entry.created_at)}</div>
                </div>
              );
            })}
        </div>
      </section>
    </div>
  );
}
