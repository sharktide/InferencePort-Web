"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import Icon from "../Icon";
import {
  DEFAULT_API_BASE,
  KeyCheckError,
  RedeemError,
  consolePath,
  decodeRedeemCode,
  expiryStatus,
  extractRedeemCode,
  fetchKeyInfo,
  formatBudget,
  formatExpiryDate,
  isStaging,
  redeemHref,
  resolveRedeemApiBase,
  validateRedeemCode,
  type DecodedKey,
  type KeyBudget,
  type KeyCheckErrorCode,
  type KeyInfo,
} from "../../lib/redeem";
import { createConfetti, createFanfare, type ConfettiApi, type FanfareApi } from "./redeemEffects";
import s from "./RedeemExperience.module.css";

type Phase = "boot" | "ready" | "checking" | "redeemed" | "rejected" | "missing" | "invalid";
type Theme = "light" | "dark";

interface RedeemResult {
  apiKey: string;
  info: KeyInfo;
}

const CONFIGURED_API_BASE = process.env.NEXT_PUBLIC_INFERENCEPORT_API_BASE || DEFAULT_API_BASE;
const DOCS_HREF = "https://docs.inferenceport.ai/";

function roleLabel(role: string): string {
  return role.replace(/[_-]+/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function checkErrorTitle(code: KeyCheckErrorCode): string {
  switch (code) {
    case "invalid":
      return "Key not valid.";
    case "budget":
      return "Budget reached.";
    case "forbidden":
      return "Key blocked.";
    case "rate-limit":
      return "Too many checks.";
    case "network":
      return "Could not connect.";
    default:
      return "Could not check key.";
  }
}

function BoltMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="170 30 320 565" fill="currentColor" aria-hidden="true">
      <path d="M320 45h145L352 233h121L183 580l105-252H183z" />
    </svg>
  );
}

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5H4Z" fill="currentColor" stroke="none" />
      {on ? (
        <>
          <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
          <path d="M18.2 6.5a7.8 7.8 0 0 1 0 11" />
        </>
      ) : (
        <>
          <path d="M16 9.5l5 5" />
          <path d="M21 9.5l-5 5" />
        </>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Top bar                                                             */
/* ------------------------------------------------------------------ */

function Topbar({
  host,
  staging,
  theme,
  soundOn,
  onThemeToggle,
  onSoundToggle,
}: {
  host: string;
  staging: boolean;
  theme: Theme;
  soundOn: boolean;
  onThemeToggle: () => void;
  onSoundToggle: () => void;
}) {
  const consoleHref = `${consolePath(host)}${staging ? "?staging=true" : ""}`;
  return (
    <header className={s.topbar}>
      <div className={s.topbarInner}>
        <div className={s.brandGroup}>
          <a className={s.brand} href={consoleHref} aria-label="InferencePort AI Developer Console">
            <BoltMark className={s.brandBolt} />
            <span className={s.brandName}>InferencePort AI</span>
            <span className={s.brandSub}>Developer Console</span>
          </a>
        </div>
        <div className={s.topActions}>
          <nav className={s.topLinks} aria-label="Console links">
            <a className={s.topLink} href={consoleHref}>Console</a>
            <a className={s.topLink} href={DOCS_HREF} target="_blank" rel="noreferrer">Docs</a>
          </nav>
          <button
            type="button"
            className={s.iconBtn}
            onClick={onSoundToggle}
            aria-pressed={soundOn}
            aria-label={soundOn ? "Mute sound effects" : "Unmute sound effects"}
            title={soundOn ? "Sound on" : "Sound off"}
          >
            <SpeakerIcon on={soundOn} />
          </button>
          <button
            type="button"
            className={s.iconBtn}
            onClick={onThemeToggle}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}

function BootScreen() {
  return (
    <main className={s.center} role="status" aria-live="polite">
      <span className={s.bootRing} aria-hidden="true">
        <BoltMark className={s.bootBolt} />
      </span>
      <span className={s.srOnly}>Loading redeem code</span>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Ready: the redeem code ticket                                       */
/* ------------------------------------------------------------------ */

function ReadyScreen({ code, onRedeem }: { code: string; onRedeem: () => void }) {
  return (
    <main className={s.main}>
      <section className={s.ready} aria-labelledby="redeem-title">
        <h1 className={s.heroTitle} id="redeem-title">
          Redeem your <span className={s.heroHighlight}>API key.</span>
        </h1>

        <div className={s.ticket}>
          <header className={s.ticketHead}>
            <span className={s.ticketBrand}>
              <BoltMark className={s.ticketBolt} /> InferencePort AI
            </span>
            <span className={s.ticketLabel}>Redeem code</span>
          </header>

          <div className={s.codeBody}>
            <code className={s.code} aria-label={`Redeem code, ${code.length} characters`}>
              {code}
            </code>
          </div>

          <div className={s.ticketCut} aria-hidden="true">
            <span className={s.notchLeft} />
            <span className={s.perf} />
            <span className={s.notchRight} />
          </div>

          <footer className={s.ticketFoot}>
            <button type="button" className={`${s.primaryBtn} ${s.redeemBtn}`} onClick={onRedeem}>
              <Icon name="gift" size={18} />
              Redeem key
              <span className={s.btnArrow} aria-hidden="true">→</span>
            </button>
          </footer>
        </div>
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Missing / invalid code entry                                        */
/* ------------------------------------------------------------------ */

function EntryScreen({
  invalid,
  message,
  initialCode,
  onSubmitCode,
}: {
  invalid: boolean;
  message: string;
  initialCode: string;
  onSubmitCode: (code: string) => void;
}) {
  const [value, setValue] = useState(initialCode);
  const [localError, setLocalError] = useState("");
  const shownError = localError || message;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = value.trim();
    const problem = validateRedeemCode(clean);
    if (problem) {
      setLocalError(problem);
      return;
    }
    setLocalError("");
    onSubmitCode(clean);
  };

  return (
    <main className={s.main}>
      <section className={s.entry} aria-labelledby="entry-title">
        <h1 className={s.heroTitle} id="entry-title">
          {invalid ? "That code didn’t work." : "Enter a redeem code."}
        </h1>
        <form className={s.entryForm} onSubmit={submit} noValidate>
          <label className={s.srOnly} htmlFor="redeem-code-input">Redeem code</label>
          <div className={s.entryRow}>
            <input
              id="redeem-code-input"
              className={s.entryInput}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                if (localError) setLocalError("");
              }}
              placeholder="Paste your redeem code"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={shownError ? true : undefined}
              aria-describedby={shownError ? "redeem-code-error" : undefined}
            />
            <button type="submit" className={s.primaryBtn}>
              Redeem <span className={s.btnArrow} aria-hidden="true">→</span>
            </button>
          </div>
          {shownError && (
            <p className={s.formError} id="redeem-code-error" role="alert">
              {shownError}
            </p>
          )}
        </form>
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Checking overlay                                                    */
/* ------------------------------------------------------------------ */

function CheckingOverlay({ code }: { code: string }) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
  }, []);

  const preview = code.length > 24 ? `${code.slice(0, 24)}…` : code;

  return (
    <div className={s.overlay} role="dialog" aria-modal="true" aria-labelledby="checking-title">
      <div className={s.overlayCard} ref={cardRef} tabIndex={-1}>
        <span className={s.spinner} aria-hidden="true">
          <BoltMark className={s.spinnerBolt} />
        </span>
        <p className={s.overlayTitle} id="checking-title">Checking your key</p>
        <div className={s.scanTrack} aria-hidden="true">
          <span className={s.scanBar} />
        </div>
        <p className={s.overlayCode} aria-hidden="true">{preview}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Redeemed                                                            */
/* ------------------------------------------------------------------ */

function BudgetCard({ budget, trigger }: { budget: KeyBudget; trigger: number }) {
  const amount = budget.amount;
  const [shown, setShown] = useState<number | null>(amount === null ? null : 0);

  useEffect(() => {
    if (amount === null) {
      setShown(null);
      return;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced || trigger <= 0) {
      setShown(amount);
      return;
    }
    let frameId = 0;
    const duration = 1400;
    const startedAt = performance.now();
    setShown(0);
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      setShown(amount * eased);
      if (progress < 1) frameId = window.requestAnimationFrame(tick);
      else setShown(amount);
    };
    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [amount, trigger]);

  const finalText = amount === null ? "∞" : formatBudget(amount);
  const value = amount === null || shown === null
    ? null
    : Number.isInteger(amount)
      ? Math.round(shown)
      : shown;
  const text = value === null ? "∞" : formatBudget(value);
  const size = finalText.length <= 5 ? "short" : finalText.length <= 8 ? "medium" : "long";

  return (
    <section className={s.budgetCard} aria-labelledby="budget-label">
      <BoltMark className={s.budgetBolt} />
      <div className={s.budgetHead}>
        <h2 className={s.budgetLabel} id="budget-label">{budget.label}</h2>
        <span className={s.budgetUnit}>{budget.unit}</span>
      </div>
      <div className={s.budgetValueWrap} key={trigger}>
        <span
          className={s.budgetNumber}
          data-size={size}
          aria-hidden="true"
        >
          {text}
        </span>
        <span className={s.srOnly}>
          {amount === null ? "No budget limit." : `${finalText} ${budget.unit}.`}
        </span>
      </div>
    </section>
  );
}

function RedeemedScreen({
  result,
  host,
  staging,
  trigger,
  headingRef,
  copied,
  copyError,
  onCopyKey,
}: {
  result: RedeemResult;
  host: string;
  staging: boolean;
  trigger: number;
  headingRef: RefObject<HTMLHeadingElement>;
  copied: boolean;
  copyError: string;
  onCopyKey: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  const { apiKey, info } = result;
  const expiry = expiryStatus(info.expiresAt, Date.now());
  const dateText = info.expiresAt ? formatExpiryDate(info.expiresAt, info.expiryDateOnly) : "Never";
  const statusLabel = expiry.state === "none"
    ? "No expiry"
    : expiry.state === "active"
      ? "Active"
      : expiry.state === "soon"
        ? "Expires soon"
        : "Expired";
  const pillClass = expiry.state === "active"
    ? s.pillActive
    : expiry.state === "soon"
      ? s.pillSoon
      : expiry.state === "expired"
        ? s.pillExpired
        : s.pillNone;

  const stagingQuery = staging ? "?staging=true" : "";
  const apiKeysHref = `${consolePath(host, "api-key/")}${stagingQuery}`;
  const redeemBase = redeemHref(host, null, stagingQuery);

  return (
    <main className={s.main}>
      <section className={s.result} aria-labelledby="reveal-title">
        <div className={s.resultHead}>
          <span className={s.verified}>
            <Icon name="check-circle" size={15} /> Key verified
          </span>
          <h1 ref={headingRef} tabIndex={-1} className={s.revealName} id="reveal-title">
            {info.name ?? "Your API key"}
          </h1>
        </div>

        <BudgetCard budget={info.budget} trigger={trigger} />

        <dl className={s.meta}>
          <div className={s.metaItem}>
            <dt className={s.metaLabel}>Expires</dt>
            <dd className={s.metaValue}>
              <span>{dateText}</span>
              <span className={`${s.pill} ${pillClass}`}>{statusLabel}</span>
            </dd>
          </div>
          {info.organization && (
            <div className={s.metaItem}>
              <dt className={s.metaLabel}>Organization</dt>
              <dd className={s.metaValue}>
                <span>{info.organization.name}</span>
                {info.organization.role && (
                  <span
                    className={`${s.pill} ${info.organization.role === "owner" ? s.pillOwner : s.pillNone}`}
                  >
                    {roleLabel(info.organization.role)}
                  </span>
                )}
              </dd>
            </div>
          )}
          {info.email && (
            <div className={s.metaItem}>
              <dt className={s.metaLabel}>Account</dt>
              <dd className={`${s.metaValue} ${s.metaEmail}`}>{info.email}</dd>
            </div>
          )}
        </dl>

        {info.hasKeyMetadata && (
          <section className={s.modelsPanel} aria-labelledby="models-title">
            <div className={s.modelsHead}>
              <h2 className={s.keyTitle} id="models-title">Allowed models</h2>
              <span className={`${s.pill} ${s.pillNone}`}>
                {info.allowedModels ? `${info.allowedModels.length} allowed` : "All models"}
              </span>
            </div>
            {info.allowedModels ? (
              <ul className={s.modelList}>
                {info.allowedModels.map((model) => (
                  <li className={s.modelChip} key={model}>{model}</li>
                ))}
              </ul>
            ) : (
              <p className={s.modelsAll}>This key can use every model.</p>
            )}
          </section>
        )}

        <section className={s.keyPanel} aria-labelledby="key-title">
          <h2 className={s.keyTitle} id="key-title">API key</h2>
          <div className={s.secretRow}>
            <pre className={s.secret} aria-label="API key"><code>{apiKey}</code></pre>
            <button
              type="button"
              className={`${s.copyBtn} ${copied ? s.copyBtnDone : ""}`}
              onClick={onCopyKey}
            >
              <Icon name={copied ? "check" : "copy"} size={16} />
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          {copyError && <p className={s.copyError} role="alert">{copyError}</p>}
        </section>

        <div className={s.actions}>
          <a className={s.primaryBtn} href={apiKeysHref}>
            Open console <span className={s.btnArrow} aria-hidden="true">→</span>
          </a>
          <a className={s.ghostBtn} href={redeemBase}>Redeem another</a>
        </div>
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Rejected by backend                                                 */
/* ------------------------------------------------------------------ */

function RejectedScreen({
  error,
  host,
  staging,
  onRetry,
}: {
  error: KeyCheckError;
  host: string;
  staging: boolean;
  onRetry: () => void;
}) {
  const canRetry = error.code === "network" || error.code === "server" || error.code === "rate-limit";
  const redeemBase = redeemHref(host, null, staging ? "?staging=true" : "");

  return (
    <main className={s.main}>
      <section className={s.rejected} aria-labelledby="reject-title">
        <span className={s.rejectIcon} aria-hidden="true">
          <Icon name="x-circle" size={28} />
        </span>
        <h1 className={s.rejectTitle} id="reject-title">{checkErrorTitle(error.code)}</h1>
        <p className={s.rejectCopy}>{error.message}</p>
        <div className={s.actions}>
          {canRetry ? (
            <>
              <button type="button" className={s.primaryBtn} onClick={onRetry}>
                <Icon name="arrow-clockwise" size={16} /> Try again
              </button>
              <a className={s.ghostBtn} href={redeemBase}>Redeem another</a>
            </>
          ) : (
            <a className={s.primaryBtn} href={redeemBase}>
              Redeem another <span className={s.btnArrow} aria-hidden="true">→</span>
            </a>
          )}
        </div>
      </section>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Page state                                                          */
/* ------------------------------------------------------------------ */

export default function RedeemExperience() {
  const [phase, setPhase] = useState<Phase>("boot");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<DecodedKey | null>(null);
  const [status, setStatus] = useState<KeyCheckError | null>(null);
  const [result, setResult] = useState<RedeemResult | null>(null);
  const [theme, setTheme] = useState<Theme>("light");
  const [soundOn, setSoundOn] = useState(true);
  const [host, setHost] = useState("");
  const [staging, setStaging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [trigger, setTrigger] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const confettiRef = useRef<ConfettiApi | null>(null);
  const fanfareRef = useRef<FanfareApi | null>(null);
  const soundOnRef = useRef(true);
  const copiedTimer = useRef<number | null>(null);
  const checkAbortRef = useRef<AbortController | null>(null);

  const getFanfare = useCallback((): FanfareApi => {
    if (!fanfareRef.current) {
      fanfareRef.current = createFanfare();
      fanfareRef.current.setEnabled(soundOnRef.current);
    }
    return fanfareRef.current;
  }, []);

  /* Boot: read console theme, sound preference and the redeem code from the URL. */
  useEffect(() => {
    setHost(window.location.hostname);
    setStaging(isStaging(window.location.search));

    let storedTheme: string | null = null;
    try {
      storedTheme = window.localStorage.getItem("console-theme");
    } catch {
      storedTheme = null;
    }
    const prefersDark = Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);
    const initialTheme: Theme = storedTheme === "dark" || storedTheme === "light" ? storedTheme : prefersDark ? "dark" : "light";
    setTheme(initialTheme);
    document.documentElement.setAttribute("data-theme", initialTheme);

    let storedSound: string | null = null;
    try {
      storedSound = window.localStorage.getItem("redeem-sound");
    } catch {
      storedSound = null;
    }
    const sound = storedSound !== "off";
    setSoundOn(sound);
    soundOnRef.current = sound;

    const found = extractRedeemCode(new URLSearchParams(window.location.search));
    if (!found) {
      setPhase("missing");
      return;
    }
    setCode(found.code);
    const problem = validateRedeemCode(found.code);
    if (problem) {
      setMessage(problem);
      setPhase("invalid");
      return;
    }
    setPhase("ready");
  }, []);

  /* Canvas confetti engine. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const api = createConfetti(canvas, { reducedMotion: reduced });
    confettiRef.current = api;
    return () => {
      api.destroy();
      if (confettiRef.current === api) confettiRef.current = null;
    };
  }, []);

  useEffect(() => () => {
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    checkAbortRef.current?.abort();
    fanfareRef.current?.close();
  }, []);

  useEffect(() => {
    if (phase !== "redeemed") return;
    headingRef.current?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    if (phase !== "redeemed" || !result) return;
    const previous = document.title;
    document.title = `${result.info.name ?? "Your API key"} · Verified · InferencePort AI`;
    return () => {
      document.title = previous;
    };
  }, [phase, result]);

  /* Confetti fires after the backend verifies the key. */
  useEffect(() => {
    if (phase !== "redeemed" || trigger === 0) return;
    confettiRef.current?.celebrate();
  }, [phase, trigger]);

  /* Check the decoded key with the backend, then load its real metadata. */
  useEffect(() => {
    if (phase !== "checking" || !pending) return;

    let cancelled = false;
    const controller = new AbortController();
    checkAbortRef.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 15000);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const minDelay = new Promise<void>((resolve) => {
      window.setTimeout(resolve, reduced ? 150 : 900);
    });

    void (async () => {
      try {
        const [info] = await Promise.all([
          fetchKeyInfo(pending.apiKey, {
            signal: controller.signal,
            apiBase: resolveRedeemApiBase(window.location.search, CONFIGURED_API_BASE),
          }),
          minDelay,
        ]);
        if (cancelled) return;
        setResult({ apiKey: pending.apiKey, info });
        setPending(null);
        setStatus(null);
        setCopied(false);
        setCopyError("");
        setTrigger((value) => value + 1);
        setPhase("redeemed");
        window.scrollTo({ top: 0, left: 0, behavior: "auto" });
        getFanfare().reveal();
      } catch (error) {
        if (cancelled) return;
        const failure = error instanceof KeyCheckError
          ? error.code === "aborted"
            ? new KeyCheckError("network", "The server took too long to answer. Try again.")
            : error
          : new KeyCheckError("server", "The server could not verify this key. Try again.");
        setStatus(failure);
        setPending(null);
        setPhase("rejected");
        window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      } finally {
        window.clearTimeout(timer);
        if (checkAbortRef.current === controller) checkAbortRef.current = null;
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [phase, pending, getFanfare]);

  const startRedeem = useCallback(() => {
    if (!code) return;
    let decoded: DecodedKey;
    try {
      decoded = decodeRedeemCode(code);
    } catch (error) {
      setMessage(error instanceof RedeemError ? error.message : "This redeem code could not be decoded.");
      setStatus(null);
      setPhase("invalid");
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      return;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    setPending(decoded);
    setResult(null);
    setStatus(null);
    setCopied(false);
    setCopyError("");
    setPhase("checking");
    getFanfare().riser(reduced ? 0.15 : 0.7);
  }, [code, getFanfare]);

  const toggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("console-theme", next);
    } catch {
      /* Theme still applies for this page view. */
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    soundOnRef.current = next;
    const fanfare = getFanfare();
    fanfare.setEnabled(next);
    try {
      window.localStorage.setItem("redeem-sound", next ? "on" : "off");
    } catch {
      /* Sound preference still applies for this page view. */
    }
    if (next) fanfare.copy();
  };

  const copyText = async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        if (!ok) throw new Error("copy failed");
      }
      setCopyError("");
      setCopied(true);
      getFanfare().copy();
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopyError("Your browser blocked the clipboard. Select the key and copy it manually.");
    }
  };

  const onCopyKey = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (!result) return;
    void copyText(result.apiKey);
    const rect = event.currentTarget.getBoundingClientRect();
    confettiRef.current?.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 26);
  };

  const handleRootPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (phase !== "redeemed") return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, input, textarea, select, summary, label, pre, code")) return;
    confettiRef.current?.burst(event.clientX, event.clientY, 24);
  };

  const openCode = (nextCode: string) => {
    window.location.assign(redeemHref(window.location.hostname, nextCode, staging ? "?staging=true" : ""));
  };

  return (
    <div className={s.experience} data-phase={phase} onPointerDown={handleRootPointerDown}>
      <Topbar
        host={host}
        staging={staging}
        theme={theme}
        soundOn={soundOn}
        onThemeToggle={toggleTheme}
        onSoundToggle={toggleSound}
      />

      {phase === "boot" && <BootScreen />}

      {phase === "ready" && <ReadyScreen code={code} onRedeem={startRedeem} />}

      {(phase === "missing" || phase === "invalid") && (
        <EntryScreen
          key={phase}
          invalid={phase === "invalid"}
          message={phase === "invalid" ? message : ""}
          initialCode={phase === "invalid" ? code : ""}
          onSubmitCode={openCode}
        />
      )}

      {phase === "checking" && pending && <CheckingOverlay code={pending.code} />}

      {phase === "rejected" && status && (
        <RejectedScreen error={status} host={host} staging={staging} onRetry={startRedeem} />
      )}

      {phase === "redeemed" && result && (
        <RedeemedScreen
          result={result}
          host={host}
          staging={staging}
          trigger={trigger}
          headingRef={headingRef}
          copied={copied}
          copyError={copyError}
          onCopyKey={onCopyKey}
        />
      )}

      <canvas ref={canvasRef} className={s.confettiCanvas} aria-hidden="true" />
    </div>
  );
}
