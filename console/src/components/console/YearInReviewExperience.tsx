"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createClient } from "@supabase/supabase-js";
import Icon from "../Icon";
import {
  REVIEW_YEAR,
  buildModelNameMap,
  buildYearInReview,
  compactNumber,
  formatCreditTotal,
  formatDayShort,
  formatHour,
  formatMonthLong,
  hasMixedUsageEvents,
  headlineUnitDetail,
  ledgerCoverageNote,
  modalityHeadline,
  percentLabel,
  plural,
  usageEventNoun,
  type YearInReview,
  type YearPersona,
  type YearServiceStat,
} from "../../lib/yearInReview";
import { consoleTabHref } from "../../lib/consoleTabs";
import { drawReviewCard } from "./reviewCard";
import { DayCalendar, ModelOrbit, StampShelf } from "./YearInReviewFun";
import {
  MAX_LEDGER_HISTORY_ROWS,
  extraLedgerRows,
  fetchLedgerHistory,
  mergeLedgerEntries,
  readSavedLedger,
  writeSavedLedger,
  type LedgerCoverage,
} from "../../lib/ledgerHistory";
import s from "./YearInReviewExperience.module.css";

const FALLBACK_API_BASE = "https://us-east-2.api.inferenceport.ai";
const STAGING_API_BASE = "https://staging-api.inferenceport.ai";

const SCENES = ["Cover", "By the numbers", "Model system", "Modalities", "Day by day", "Your type", "Share"] as const;
const CONTENTS = SCENES.slice(1);
const LAST_SCENE = SCENES.length - 1;

type Phase = "loading" | "signed-out" | "error" | "empty" | "ready";

function coverageNote(meta: { coverage: LedgerCoverage; records: number; savedRows: number }): string {
  if (meta.coverage === "capped") {
    const saved = meta.savedRows > 0 ? ", including " + meta.savedRows + " saved in this browser" : "";
    return "Based on your " + meta.records + " most recent wallet records" + saved + ". This recap stops at " + MAX_LEDGER_HISTORY_ROWS.toLocaleString("en-US") + " records, so older " + REVIEW_YEAR + " activity may be missing.";
  }
  return ledgerCoverageNote(REVIEW_YEAR, meta.records, meta.savedRows);
}

interface LinkSet { home: string; overview: string; account: string; playground: string }

function linksForHost(hostname: string): LinkSet {
  return {
    home: (hostname === "console.inferenceport.ai" ? "" : "/console") + "/",
    overview: consoleTabHref("overview", hostname),
    account: consoleTabHref("account", hostname),
    playground: consoleTabHref("playground", hostname),
  };
}

const DEFAULT_LINKS: LinkSet = {
  home: "/console/",
  overview: "/console/overview/",
  account: "/console/account/",
  playground: "/console/playground/",
};

function BoltMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="170 30 320 565" fill="currentColor" aria-hidden="true">
      <path d="M320 45h145L352 233h121L183 580l105-252H183z" />
    </svg>
  );
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function CountUp({ value, format, duration = 900 }: { value: number; format: (n: number) => string; duration?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!Number.isFinite(value) || value <= 0) { setShown(Number.isFinite(value) ? value : 0); return; }
    const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setShown(value); return; }
    let frame = 0;
    let start: number | null = null;
    const tick = (time: number) => {
      if (start === null) start = time;
      const progress = Math.min(1, (time - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setShown(value * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    setShown(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return (
    <span>
      <span aria-hidden="true">{format(shown)}</span>
      <span className={s.srOnly}>{format(value)}</span>
    </span>
  );
}

interface MetricItem { label: string; value: ReactNode; hint?: string }

function Metrics({ items, className }: { items: MetricItem[]; className?: string }) {
  return (
    <div className={s.metrics + (className ? " " + className : "")}>
      {items.map((item) => (
        <div key={item.label} className={s.metric}>
          <span className={s.metricLabel}>{item.label}</span>
          <strong className={s.metricValue}>{item.value}</strong>
          {item.hint && <span className={s.metricHint}>{item.hint}</span>}
        </div>
      ))}
    </div>
  );
}

function ServicesList({ services, byCredits }: { services: YearServiceStat[]; byCredits: boolean }) {
  return (
    <div className={s.serviceList}>
      {services.map((service) => (
        <div key={service.key} className={s.serviceRow}>
          <div className={s.serviceTop}>
            <strong>{service.label}</strong>
            <span>{percentLabel(service.share)}%</span>
          </div>
          <div className={s.barTrack} aria-hidden="true"><span className={s.barFill} style={{ width: Math.max(3, Math.round(service.share * 100)) + "%" }} /></div>
          <div className={s.serviceMeta}>
            {formatCreditTotal(service.credits)} credits · {compactNumber(service.requests)} {plural(service.requests, "event")} · {percentLabel(service.share)}% of your {byCredits ? "spend" : "usage"}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- Experience ---------- */

export default function YearInReviewExperience() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [data, setData] = useState<YearInReview | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [meta, setMeta] = useState({ truncated: false, coverage: "complete" as LedgerCoverage, records: 0, savedRows: 0, name: "" });
  const [scene, setScene] = useState(0);
  const [links, setLinks] = useState<LinkSet>(DEFAULT_LINKS);
  const [chartMetric, setChartMetric] = useState<"credits" | "requests">("credits");
  const [activeMonth, setActiveMonth] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const navigated = useRef(false);
  const feedbackTimer = useRef<number | null>(null);

  /* Host-aware console links (the console subdomain serves at the root). */
  useEffect(() => {
    setLinks(linksForHost(window.location.hostname));
  }, []);

  /* Match the console theme so the recap and the Overview banner use the same palette. */
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("console-theme"); } catch { saved = null; }
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.setAttribute("data-theme", saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light");
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    };
  }, []);

  /* Find the signed-in user through the same config + Supabase session the console uses, then read the personal ledger. */
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    async function load() {
      setPhase("loading");
      setError("");
      setFeedback("");
      setDownloadError("");
      try {
        const staging = new URLSearchParams(window.location.search).get("staging") === "true";
        const bootstrapBase = staging ? STAGING_API_BASE : FALLBACK_API_BASE;
        const configResponse = await fetch(bootstrapBase + "/v1/config", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        });
        if (!configResponse.ok) throw new Error("Unable to reach InferencePort (HTTP " + configResponse.status + ").");
        const cfg = await configResponse.json().catch(() => ({})) as {
          dashboard?: { apiBaseUrl?: string };
          supabase?: { url?: string; publishableKey?: string };
        };
        const configuredBase = String(cfg?.dashboard?.apiBaseUrl || "").trim();
        const apiBase = staging ? STAGING_API_BASE : configuredBase.startsWith("https://") ? configuredBase.replace(/\/$/, "") : FALLBACK_API_BASE;
        const supabaseUrl = cfg?.supabase?.url;
        const supabaseKey = cfg?.supabase?.publishableKey;
        if (!supabaseUrl || !supabaseKey) throw new Error("Sign-in is not configured for this environment.");
        const client = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: true } });
        const { data: sessionData } = await client.auth.getSession();
        const session = sessionData.session;
        if (cancelled) return;
        if (!session?.access_token) { setPhase("signed-out"); return; }

        const userKey = String(session.user?.id || session.user?.email || "");
        let storage: Storage | null = null;
        try { storage = window.localStorage; } catch { storage = null; }
        const savedRows = readSavedLedger(storage, userKey);
        const catalogHeaders = { Authorization: "Bearer " + session.access_token };
        const fetchCatalog = async (path: string): Promise<unknown[]> => {
          try {
            const response = await fetch(apiBase + path, {
              headers: catalogHeaders,
              signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
            });
            if (!response.ok) return [];
            const body = await response.json().catch(() => ({}));
            return Array.isArray(body) ? body : body && Array.isArray(body.data) ? body.data : [];
          } catch (err) {
            if (controller.signal.aborted) throw err;
            return [];
          }
        };
        const [{ rows: apiRows, coverage }, catalogs] = await Promise.all([
          fetchLedgerHistory(apiBase, session.access_token, controller.signal),
          Promise.all([fetchCatalog("/v1/models"), fetchCatalog("/gen/models")]),
        ]);
        if (cancelled) return;
        const modelNames = buildModelNameMap(catalogs.flat());
        const merged = mergeLedgerEntries(apiRows, savedRows);
        const savedExtra = extraLedgerRows(merged, apiRows);
        writeSavedLedger(storage, userKey, merged);
        const built = buildYearInReview(merged, REVIEW_YEAR, modelNames);
        const email = String(session.user?.email || "");
        const username = (email.split("@")[0] || "").replace(/[._-]+/g, " ").trim();
        const name = username ? username.replace(/\b\w/g, (letter) => letter.toUpperCase()) : "";
        setMeta({ truncated: coverage !== "complete", coverage, records: merged.length, savedRows: savedExtra, name });
        setData(built);
        setActiveMonth(null);
        setScene(0);
        navigated.current = false;
        setPhase(built.persona ? "ready" : "empty");
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
        setError(err instanceof Error ? err.message : "Unable to load your recap.");
        setPhase("error");
      }
    }
    void load();
    return () => { cancelled = true; controller.abort(); };
  }, [attempt]);

  const goTo = useCallback((next: number) => {
    navigated.current = true;
    setScene(Math.max(0, Math.min(LAST_SCENE, next)));
  }, []);

  useEffect(() => {
    if (phase !== "ready" || !navigated.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    headingRef.current?.focus({ preventScroll: true });
  }, [scene, phase]);

  useEffect(() => {
    if (phase !== "ready") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        navigated.current = true;
        setScene((current) => Math.min(LAST_SCENE, current + 1));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        navigated.current = true;
        setScene((current) => Math.max(0, current - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  const summaryText = useMemo(() => {
    if (!data?.persona) return "";
    const mixed = hasMixedUsageEvents(data.totals);
    const lines = [
      "My " + REVIEW_YEAR + " in review on InferencePort: " + data.persona.title,
      compactNumber(data.totals.requests) + " " + plural(data.totals.requests, mixed ? "usage event" : "request") + " · " + formatCreditTotal(data.totals.credits) + " credits · " + data.totals.modelCount + " " + plural(data.totals.modelCount, "model"),
    ];
    if (data.topModels[0]) lines.push("Top model: " + data.topModels[0].name + " (" + percentLabel(data.topModels[0].share) + "% of model " + (data.modelShareBasis === "credits" ? "spend" : "requests") + ")");
    if (data.peakMonth) lines.push("Busiest month: " + formatMonthLong(data.peakMonth.month));
    if (data.busiestHour) lines.push("Busiest hour: " + formatHour(data.busiestHour.hour) + " UTC");
    if (data.longestStreak) lines.push("Longest streak: " + data.longestStreak.days + " " + plural(data.longestStreak.days, "day"));
    if (meta.truncated) lines.push(coverageNote(meta));
    lines.push("See yours: https://inferenceport.ai/console/" + REVIEW_YEAR + "/");
    return lines.join("\n");
  }, [data, meta]);

  const copySummary = async () => {
    if (!summaryText) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summaryText);
      } else {
        const area = document.createElement("textarea");
        area.value = summaryText;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand("copy");
        area.remove();
        if (!copied) throw new Error("copy failed");
      }
      setFeedback("Summary copied.");
    } catch {
      setFeedback("Could not copy automatically. Select the card text and copy it instead.");
    }
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current = window.setTimeout(() => setFeedback(""), 3600);
  };

  const downloadCard = () => {
    if (!data?.persona) return;
    setDownloadError("");
    try {
      const canvas = document.createElement("canvas");
      drawReviewCard(canvas, data, { truncated: meta.truncated, records: meta.records, savedRows: meta.savedRows });
      canvas.toBlob((blob) => {
        if (!blob) {
          setDownloadError("Could not build the card image. Try a screenshot instead.");
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "inferenceport-" + REVIEW_YEAR + "-in-review.png";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }, "image/png");
    } catch {
      setDownloadError("Could not build the card image. Try a screenshot instead.");
    }
  };

  function renderScene(current: YearInReview, persona: YearPersona): ReactNode {
    const mixed = hasMixedUsageEvents(current.totals);
    const eventNoun = usageEventNoun(current.totals);
    switch (scene) {
      case 0:
        return (
          <div className={s.cover}>
            <div className={s.coverCopy}>
              <p className={s.kicker}>InferencePort · {REVIEW_YEAR} year in review</p>
              <h1 id="scene-title" ref={headingRef} tabIndex={-1} className={s.displayHeading}>
                Your year,<br /><span className={s.highlight}>in review.</span>
              </h1>
              <p className={s.coverLead}>
                {meta.name ? meta.name + ", here" : "Here"} is how you used InferencePort in {REVIEW_YEAR}: what you ran, when you worked, and what stood out.
              </p>
              <div className={s.coverActions}>
                <button type="button" className={s.primaryBtn} onClick={() => goTo(1)}>Start the recap <span aria-hidden="true">→</span></button>
                <span className={s.coverMeta}>{compactNumber(current.totals.requests)} {plural(current.totals.requests, eventNoun)} · {current.totals.modelCount} {plural(current.totals.modelCount, "model")} · {current.totals.activeDays} active {plural(current.totals.activeDays, "day")}</span>
              </div>
              {meta.truncated && <p className={s.truncationNote} role="note">{coverageNote(meta)}</p>}
            </div>
            <aside className={s.coverCard} aria-label={"What is in your " + REVIEW_YEAR + " recap"}>
              <div className={s.coverCardTop}><span>Contents</span><span>{REVIEW_YEAR}</span></div>
              <ol className={s.coverList}>
                {CONTENTS.map((label, index) => (
                  <li key={label}><span className={s.coverNum}>{pad2(index + 1)}</span><span>{label}</span></li>
                ))}
              </ol>
              <p className={s.coverCardFoot}>Personal usage · Dates and hours in UTC</p>
            </aside>
          </div>
        );

      case 1: {
        const unitDetail = headlineUnitDetail(current);
        const range = current.firstActivity && current.lastActivity
          ? (current.firstActivity === current.lastActivity ? formatDayShort(current.firstActivity) : formatDayShort(current.firstActivity) + " – " + formatDayShort(current.lastActivity))
          : "No active days recorded";
        return (
          <div>
            <p className={s.kicker}>01 / By the numbers</p>
            <h2 id="scene-title" ref={headingRef} tabIndex={-1} className={s.heading}>Your {REVIEW_YEAR} at a glance.</h2>
            <p className={s.lead}>
              {meta.truncated
                ? (meta.coverage === "capped"
                  ? "A snapshot from " + meta.records + " loaded wallet records" + (meta.savedRows > 0 ? ", including " + meta.savedRows + " saved in this browser." : ".")
                  : "A snapshot from your " + meta.records + " most recent wallet records" + (meta.savedRows > 0 ? ", including " + meta.savedRows + " saved in this browser." : "."))
                : "Every billable " + eventNoun + " in " + REVIEW_YEAR + ", counted in one place."}
            </p>
            <Metrics items={[
              { label: mixed ? "Usage events" : "Requests", value: <CountUp value={current.totals.requests} format={compactNumber} />, hint: "Billable activity in " + REVIEW_YEAR },
              { label: "Credits spent", value: <CountUp value={current.totals.credits} format={formatCreditTotal} />, hint: current.totals.nonApiCredits > 0.00005 ? "Includes " + formatCreditTotal(current.totals.nonApiCredits) + " outside the model API" : "1 credit = $1.00" },
              { label: "Active days", value: <CountUp value={current.totals.activeDays} format={compactNumber} />, hint: range },
              { label: "Models used", value: <CountUp value={current.totals.modelCount} format={compactNumber} />, hint: current.totals.modalityCount + " " + plural(current.totals.modalityCount, "modality", "modalities") + " used" },
            ]} />
            {(unitDetail || current.biggestCharge) && (
              <dl className={s.detailList}>
                {unitDetail && (
                  <div className={s.detailRow}>
                    <dt>{unitDetail.label}</dt>
                    <dd><strong>{compactNumber(unitDetail.value)}</strong> {unitDetail.unit}</dd>
                  </div>
                )}
                {current.biggestCharge && (
                  <div className={s.detailRow}>
                    <dt>Biggest single charge</dt>
                    <dd><strong>{formatCreditTotal(current.biggestCharge.credits)} credits</strong><span>{current.biggestCharge.label}{current.biggestCharge.at ? " · " + formatDayShort(current.biggestCharge.at) : ""}</span></dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        );
      }

      case 2: {
        const top = current.topModels[0];
        if (!top) {
          return (
            <div>
              <p className={s.kicker}>02 / Model system</p>
              <h2 id="scene-title" ref={headingRef} tabIndex={-1} className={s.heading}>No model API usage this year.</h2>
              <p className={s.lead}>No model API calls were logged in {REVIEW_YEAR}. Here is where your usage went.</p>
              <ServicesList services={current.services} byCredits={current.totals.credits > 0} />
            </div>
          );
        }
        const basis = current.modelShareBasis;
        const basisLabel = basis === "credits" ? "spend" : "requests";
        const topValue = basis === "credits" ? top.credits : top.requests;
        return (
          <div>
            <p className={s.kicker}>02 / Model system</p>
            <h2 id="scene-title" ref={headingRef} tabIndex={-1} className={s.heading}>{top.name}</h2>
            <p className={s.lead}>
              {top.name} took {percentLabel(top.share)}% of your model {basisLabel} in {REVIEW_YEAR}
              {basis === "credits" ? ", across " + compactNumber(top.requests) + " " + plural(top.requests, "request") : ""}.
            </p>
            <div className={s.modelLayout}>
              <ModelOrbit models={current.topModels} basis={basis} year={REVIEW_YEAR} totalModelCount={current.totals.modelCount} />
              <div className={s.modelPanel}>
                <div className={s.modelHead}>
                  <span>Top models</span>
                  <span>{basis === "credits" ? "Share of spend" : "Share of requests"}</span>
                </div>
                <ol className={s.modelList} aria-label="Your top models">
                  {current.topModels.map((model, index) => {
                    const value = basis === "credits" ? model.credits : model.requests;
                    const width = topValue > 0 ? Math.max(6, Math.round((value / topValue) * 100)) : 0;
                    return (
                      <li key={model.name} className={s.modelRow}>
                        <span className={s.modelRank} aria-hidden="true">{pad2(index + 1)}</span>
                        <div className={s.modelMain}>
                          <div className={s.modelTop}>
                            <strong className={s.modelItemName}>{model.name}</strong>
                            <span className={s.modelShare}>{percentLabel(model.share)}%</span>
                          </div>
                          <div className={s.barTrack} aria-hidden="true"><span className={s.barFill} style={{ width: width + "%" }} /></div>
                          <div className={s.modelMeta}>{compactNumber(model.requests)} {plural(model.requests, "request")} · {formatCreditTotal(model.credits)} credits</div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
            <p className={s.footnote}>
              You used {current.totals.modelCount} different {plural(current.totals.modelCount, "model")} in {REVIEW_YEAR}
              {current.totals.modelCount > current.topModels.length ? ". The top " + current.topModels.length + " are shown." : "."}
            </p>
          </div>
        );
      }

      case 3: {
        if (!current.modalities.length) {
          const topService = current.services[0];
          return (
            <div>
              <p className={s.kicker}>03 / Modalities</p>
              <h2 id="scene-title" ref={headingRef} tabIndex={-1} className={s.heading}>No model calls to break down.</h2>
              <p className={s.lead}>Your {REVIEW_YEAR} activity stayed within other InferencePort services.</p>
              {topService && (
                <dl className={s.detailList}>
                  <div className={s.detailRow}>
                    <dt>Top service</dt>
                    <dd><strong>{topService.label}</strong><span>{formatCreditTotal(topService.credits)} credits · {compactNumber(topService.requests)} {plural(topService.requests, "event")}</span></dd>
                  </div>
                </dl>
              )}
              <p className={s.footnote}>The Model system section has the full service breakdown.</p>
            </div>
          );
        }
        const modalityBasis = current.modalityShareBasis;
        const headline = modalityHeadline(current.modalities, REVIEW_YEAR);
        return (
          <div>
            <p className={s.kicker}>03 / Modalities</p>
            <h2 id="scene-title" ref={headingRef} tabIndex={-1} className={s.heading}>{headline.heading}</h2>
            <p className={s.lead}>{headline.lead}</p>
            <div className={s.serviceList}>
              {current.modalities.map((modality) => {
                const unitText = modality.units > 0 && modality.unitLabel ? compactNumber(modality.units) + " " + modality.unitLabel : null;
                return (
                  <div key={modality.key} className={s.serviceRow}>
                    <div className={s.serviceTop}>
                      <strong>{modality.label}</strong>
                      <span>{percentLabel(modality.share)}%</span>
                    </div>
                    <div className={s.barTrack} aria-hidden="true"><span className={s.barFill} style={{ width: Math.max(4, Math.round(modality.share * 100)) + "%" }} /></div>
                    <div className={s.serviceMeta}>
                      {compactNumber(modality.requests)} {plural(modality.requests, "request")}{unitText ? " · " + unitText : ""} · {formatCreditTotal(modality.credits)} credits
                    </div>
                  </div>
                );
              })}
            </div>
            <p className={s.footnote}>Shares use model {modalityBasis === "requests" ? "requests" : "credits"} for {REVIEW_YEAR}.</p>
          </div>
        );
      }

      case 4: {
        const defaultMonth = current.peakMonth ? current.peakMonth.month - 1 : 0;
        const monthIndex = activeMonth !== null && activeMonth >= 0 && activeMonth < 12 ? activeMonth : defaultMonth;
        const activeMonthStats = current.months[monthIndex];
        const maxMonthValue = Math.max(0, ...current.months.map((month) => month[chartMetric]));
        const streakText = current.longestStreak ? current.longestStreak.days + " " + plural(current.longestStreak.days, "day") : "0 days";
        const range = current.firstActivity && current.lastActivity
          ? (current.firstActivity === current.lastActivity ? formatDayShort(current.firstActivity) : formatDayShort(current.firstActivity) + " – " + formatDayShort(current.lastActivity))
          : "No active days recorded";
        return (
          <div>
            <p className={s.kicker}>04 / Day by day</p>
            <h2 id="scene-title" ref={headingRef} tabIndex={-1} className={s.heading}>
              {current.peakMonth ? formatMonthLong(current.peakMonth.month) + " was your busiest month." : "Your year, month by month."}
            </h2>
            <p className={s.lead}>
              {current.peakMonth
                ? formatCreditTotal(current.peakMonth.credits) + " credits and " + compactNumber(current.peakMonth.requests) + " " + plural(current.peakMonth.requests, eventNoun) + " in " + current.peakMonth.label + " " + REVIEW_YEAR + "."
                : "No usage was recorded in " + REVIEW_YEAR + "."}
            </p>
            <div className={s.chartCard}>
              <div className={s.chartHead}>
                <strong className={s.chartTitle}>{chartMetric === "credits" ? "Credits by month" : mixed ? "Usage events by month" : "Requests by month"}</strong>
                <div className={s.metricToggle} role="group" aria-label="Chart metric">
                  <button type="button" aria-pressed={chartMetric === "credits"} onClick={() => setChartMetric("credits")}>Credits</button>
                  <button type="button" aria-pressed={chartMetric === "requests"} onClick={() => setChartMetric("requests")}>{mixed ? "Events" : "Requests"}</button>
                </div>
              </div>
              <div className={s.monthChart} role="group" aria-label={"Monthly " + (chartMetric === "credits" ? "credits" : mixed ? "usage events" : "requests") + " for " + REVIEW_YEAR}>
                {current.months.map((month, index) => {
                  const value = month[chartMetric];
                  const ratio = maxMonthValue > 0 ? value / maxMonthValue : 0;
                  const height = ratio > 0 ? Math.max(5, Math.round(ratio * 100)) : 0;
                  const selected = monthIndex === index;
                  return (
                    <button
                      key={month.month}
                      type="button"
                      className={s.monthCol + (selected ? " " + s.monthSelected : "")}
                      aria-label={month.label + " " + REVIEW_YEAR + ": " + formatCreditTotal(month.credits) + " credits, " + compactNumber(month.requests) + " " + plural(month.requests, eventNoun)}
                      aria-pressed={selected}
                      onMouseEnter={() => setActiveMonth(index)}
                      onFocus={() => setActiveMonth(index)}
                      onClick={() => setActiveMonth(index)}
                    >
                      <span className={s.monthBarWrap} aria-hidden="true"><span className={s.monthBar} style={{ height: height + "%" }} /></span>
                      <span className={s.monthLabel} aria-hidden="true">{month.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className={s.monthDetail} aria-live="polite">
                <strong>{activeMonthStats.label} {REVIEW_YEAR}</strong>
                <span>{formatCreditTotal(activeMonthStats.credits)} credits</span>
                <span>{compactNumber(activeMonthStats.requests)} {plural(activeMonthStats.requests, eventNoun)}</span>
              </div>
            </div>
            <DayCalendar year={REVIEW_YEAR} days={current.dayActivity} busiestDay={current.busiestDay} eventNoun={eventNoun} />
            <Metrics className={s.metricsSpaced} items={[
              { label: "Busiest hour (UTC)", value: current.busiestHour ? formatHour(current.busiestHour.hour) : "—", hint: current.busiestHour ? percentLabel(current.busiestHour.share) + "% of " + plural(2, eventNoun) : "No " + plural(2, eventNoun) + " logged" },
              { label: "Busiest weekday", value: current.busiestWeekday?.label ?? "—", hint: current.busiestWeekday ? percentLabel(current.busiestWeekday.share) + "% of " + plural(2, eventNoun) : "No " + plural(2, eventNoun) + " logged" },
              { label: "Longest streak", value: streakText, hint: current.longestStreak ? formatDayShort(current.longestStreak.start) + " – " + formatDayShort(current.longestStreak.end) : "No active days recorded" },
              { label: "Active days", value: compactNumber(current.totals.activeDays), hint: range },
            ]} />
            <p className={s.footnote}>Hours, weekdays and calendar days use UTC, like your usage page.</p>
          </div>
        );
      }

      case 5: {
        const maxHour = Math.max(1, ...current.hours);
        return (
          <div>
            <p className={s.kicker}>05 / Your type</p>
            <p className={s.personaIntro}>Your {REVIEW_YEAR} type is</p>
            <h2 id="scene-title" ref={headingRef} tabIndex={-1} className={s.personaHeading}>
              <span className={s.highlight}>{persona.title}</span>
            </h2>
            <p className={s.personaKicker}>{persona.kicker}</p>
            <p className={s.personaBlurb}>{persona.blurb}</p>
            <p className={s.personaProof}><Icon name="check-circle" size={18} aria-hidden="true" /><span>{persona.proof}</span></p>
            <div className={s.hourCard}>
              <div className={s.chartHead}>
                <strong className={s.chartTitle}>When you show up</strong>
                <span className={s.hourMeta}>UTC · 24 hours</span>
              </div>
              <div
                className={s.hourChart}
                role="img"
                aria-label={"Hour of day in UTC, by " + eventNoun + ". Busiest hour: " + (current.busiestHour ? formatHour(current.busiestHour.hour) + " UTC" : "none recorded") + "."}
              >
                {current.hours.map((count, hour) => {
                  const ratio = maxHour > 0 ? count / maxHour : 0;
                  const height = count > 0 ? Math.max(4, Math.round(ratio * 100)) : 2;
                  const isPeak = current.busiestHour?.hour === hour;
                  return (
                    <span key={hour} className={s.hourCol}>
                      <span className={s.hourBar + (isPeak ? " " + s.hourBarPeak : "")} style={{ height: height + "%" }} />
                    </span>
                  );
                })}
              </div>
              <div className={s.hourAxis} aria-hidden="true"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
              {current.busiestHour && (
                <p className={s.hourNote}>Busiest hour: <strong>{formatHour(current.busiestHour.hour)} UTC</strong> · {percentLabel(current.busiestHour.share)}% of {plural(2, eventNoun)}</p>
              )}
            </div>
            <StampShelf data={current} />
          </div>
        );
      }

      default: {
        const shareStreak = current.longestStreak ? current.longestStreak.days + " " + plural(current.longestStreak.days, "day") : "—";
        return (
          <div>
            <p className={s.kicker}>06 / Share</p>
            <h2 id="scene-title" ref={headingRef} tabIndex={-1} className={s.heading}>Take your year with you.</h2>
            <p className={s.lead}>Save the card, copy a short summary, or replay the year.</p>
            <div className={s.shareLayout}>
              <div className={s.shareCard}>
                <div className={s.shareHead}>
                  <span className={s.shareBrand}><BoltMark className={s.shareBolt} /> InferencePort</span>
                  <span className={s.shareYear}>{REVIEW_YEAR} · Year in review</span>
                </div>
                <p className={s.shareTypeLabel}>Your {REVIEW_YEAR} type</p>
                <p className={s.shareType}>{persona.title}</p>
                <p className={s.shareKicker}>{persona.kicker}</p>
                <dl className={s.shareStats}>
                  <div><dt>{mixed ? "Usage events" : "Requests"}</dt><dd>{compactNumber(current.totals.requests)}</dd></div>
                  <div><dt>Credits spent</dt><dd>{formatCreditTotal(current.totals.credits)}</dd></div>
                  <div><dt>Active days</dt><dd>{current.totals.activeDays}</dd></div>
                  <div><dt>Models used</dt><dd>{current.totals.modelCount}</dd></div>
                  <div><dt>Longest streak</dt><dd>{shareStreak}</dd></div>
                  <div><dt>Busiest month</dt><dd>{current.peakMonth ? formatMonthLong(current.peakMonth.month) : "—"}</dd></div>
                </dl>
                {current.topModels[0] && (
                  <p className={s.shareModel}><span>Top model</span><strong>{current.topModels[0].name}</strong></p>
                )}
                <p className={s.shareFoot}>Your {REVIEW_YEAR} in review · inferenceport.ai</p>
              </div>
              <div className={s.shareSide}>
                <div className={s.shareActions}>
                  <button type="button" className={s.primaryBtn} onClick={downloadCard}><Icon name="download" size={17} aria-hidden="true" /> Download card</button>
                  <button type="button" className={s.ghostBtn} onClick={() => void copySummary()}><Icon name="copy" size={17} aria-hidden="true" /> Copy summary</button>
                  <button type="button" className={s.ghostBtn} onClick={() => goTo(0)}><Icon name="arrow-clockwise" size={17} aria-hidden="true" /> Replay</button>
                  <a className={s.ghostBtn} href={links.overview}>Back to console</a>
                </div>
                <p className={s.feedback} role="status" aria-live="polite">{feedback}</p>
                {downloadError && <p className={s.feedbackAlert} role="alert">{downloadError}</p>}
                <p className={s.disclosure}>
                  {meta.truncated
                    ? coverageNote(meta)
                    : "Built from all " + meta.records + " personal wallet " + plural(meta.records, "record") + (meta.savedRows > 0 ? ", including " + meta.savedRows + " saved in this browser" : "") + "."}
                  {" "}Dates and hours use UTC and settlement time. Fractional billing can group several requests in one record.
                </p>
              </div>
            </div>
          </div>
        );
      }
    }
  }

  let main: ReactNode;
  if (phase === "loading") {
    main = (
      <div className={s.loading} role="status" aria-live="polite">
        <span className={s.spinner} aria-hidden="true" />
        <p className={s.loadingTitle}>Loading your {REVIEW_YEAR} in review…</p>
        <p className={s.loadingSub}>Reading your personal usage.</p>
      </div>
    );
  } else if (phase === "signed-out") {
    main = (
      <div className={s.stateCard}>
        <span className={s.stateIcon} aria-hidden="true"><Icon name="lock-simple" size={24} /></span>
        <h1 className={s.stateTitle}>Sign in to see your {REVIEW_YEAR} in review.</h1>
        <p className={s.stateText}>Your recap is built from your personal InferencePort usage in {REVIEW_YEAR}. Sign in to your console account to open it.</p>
        <div className={s.stateActions}>
          <a className={s.primaryBtn} href={links.account}>Sign in to the console</a>
          <a className={s.ghostBtn} href={links.home}>Back to home</a>
        </div>
      </div>
    );
  } else if (phase === "error") {
    main = (
      <div className={s.stateCard}>
        <span className={s.stateIcon} aria-hidden="true"><Icon name="warning-circle" size={24} /></span>
        <h1 className={s.stateTitle}>We could not load your {REVIEW_YEAR} in review.</h1>
        <p className={s.stateText} role="alert">{error || "Something went wrong while reading your usage."}</p>
        <div className={s.stateActions}>
          <button type="button" className={s.primaryBtn} onClick={() => setAttempt((value) => value + 1)}>Try again</button>
          <a className={s.ghostBtn} href={links.overview}>Back to console</a>
        </div>
      </div>
    );
  } else if (phase === "empty" || !data?.persona) {
    main = (
      <div className={s.stateCard}>
        <span className={s.stateIcon} aria-hidden="true"><Icon name="gauge" size={24} /></span>
        <h1 className={s.stateTitle}>Your {REVIEW_YEAR} recap is still empty.</h1>
        <p className={s.stateText}>No personal usage was recorded in {REVIEW_YEAR} for this account yet. Make a request in the Playground or with the API, then come back.</p>
        <div className={s.stateActions}>
          <a className={s.primaryBtn} href={links.playground}>Open Playground</a>
          <a className={s.ghostBtn} href={links.overview}>Back to console</a>
        </div>
        <p className={s.disclosure}>This recap uses only your personal wallet usage ledger for {REVIEW_YEAR}.</p>
      </div>
    );
  } else {
    main = renderScene(data, data.persona);
  }

  const isReady = phase === "ready";

  return (
    <div className={s.experience} data-scene={isReady ? scene : "state"} data-phase={phase}>
      <header className={s.topbar}>
        <div className={s.topbarInner}>
          <a className={s.brand} href={links.home}>
            <BoltMark className={s.brandBolt} />
            <span>InferencePort</span>
            <span className={s.brandTag}>{REVIEW_YEAR}</span>
          </a>
          <a className={s.exit} href={links.overview}><span aria-hidden="true">←</span> Console</a>
        </div>
      </header>

      <main className={s.stage}>
        <section key={isReady ? scene : phase} className={s.scene + (isReady ? "" : " " + s.stateScene)} aria-label={isReady ? SCENES[scene] : REVIEW_YEAR + " Year in Review status"}>
          {main}
          {isReady && meta.truncated && scene >= 1 && scene < LAST_SCENE && (
            <p className={s.truncationNote} role="note">
              {coverageNote(meta)}
            </p>
          )}
        </section>
      </main>

      {isReady && (
        <nav className={s.controls} aria-label="Recap navigation">
          <div className={s.controlsInner}>
            <button type="button" className={s.controlBtn} onClick={() => goTo(scene - 1)} disabled={scene === 0}>← Back</button>
            <div className={s.progress}>
              <div className={s.segments} role="group" aria-label="Sections">
                {SCENES.map((name, index) => (
                  <button
                    key={name}
                    type="button"
                    className={s.segBtn}
                    aria-label={"Section " + (index + 1) + ": " + name}
                    aria-current={scene === index ? "step" : undefined}
                    onClick={() => goTo(index)}
                  >
                    <span className={s.seg + (scene === index ? " " + s.segActive : "")} />
                  </button>
                ))}
              </div>
              <span className={s.counter} aria-hidden="true">{pad2(scene + 1)} / {pad2(SCENES.length)}</span>
            </div>
            {scene < LAST_SCENE
              ? <button type="button" className={s.controlNext} onClick={() => goTo(scene + 1)}>Next <span aria-hidden="true">→</span></button>
              : <button type="button" className={s.controlNext} onClick={() => goTo(0)}>Replay <span aria-hidden="true">↺</span></button>}
          </div>
        </nav>
      )}
    </div>
  );
}
